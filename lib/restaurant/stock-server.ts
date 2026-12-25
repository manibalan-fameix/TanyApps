import { and, eq, gt, gte, inArray, isNotNull, lt, sql } from "drizzle-orm"

import { coupons, menuItems, orders, rentals, stockAdjustments } from "../db/schema"
import { scopedDb, scopedTransaction, type ScopedDb } from "../db/scoped"
import { type Visit, TIME_TAKEN, freeTime, holdTime, isDeadlock, isTimeTaken } from "../experts/store"
import { syncBookingsSoon } from "../experts/google-sync"
import { newOrderCode } from "./orders"
import { type RentalRow, piecesFree, rentalPieces } from "./rental"
import { unitsByItem } from "./stock"
import { queueSafely, whatsappActive } from "../whatsapp/queue"
import { updateForChange } from "../whatsapp/updates"

export type Reserved = { itemId: string; qty: number; after: number }

/** Thrown inside a transaction when a dish cannot cover the order. It rolls back everything already taken. */
export class StockShortage extends Error {}

/**
 * Holds the days of a rental order, on the caller's transaction. Each product's row is locked first (a no-op update), so two
 * customers renting the last free piece for the same days queue up here and the second one finds it taken. Throws StockShortage
 * when a piece is not free; the transaction then rolls back.
 */
export async function holdRentalDays(db: ScopedDb, orderId: string, rows: RentalRow[]): Promise<void> {
  for (const itemId of [...new Set(rows.map((r) => r.itemId))].sort()) {
    const [item] = await db.menuItems.update({ sortOrder: sql`${menuItems.sortOrder}` as unknown as number }, eq(menuItems.id, itemId)).returning({ name: menuItems.name, stock: menuItems.stockQuantity })
    if (!item) throw new StockShortage("This piece is no longer available.")
    const mine = rows.filter((r) => r.itemId === itemId)
    const until = mine.map((r) => r.freeFrom).sort().at(-1)!
    const from = mine.map((r) => r.startsOn).sort()[0]
    const booked = (await db.rentals.select(and(eq(rentals.itemId, itemId), eq(rentals.isActive, true), lt(rentals.startsOn, until), gt(rentals.freeFrom, from))!)).map((b) => ({ from: b.startsOn, until: b.freeFrom, qty: b.qty }))
    for (const r of mine) {
      if (!piecesFree(rentalPieces(item.stock), booked, r.startsOn, r.freeFrom, r.qty)) throw new StockShortage(`${item.name} is already booked for those days. Pick another date.`)
      booked.push({ from: r.startsOn, until: r.freeFrom, qty: r.qty })
    }
  }
  for (const r of rows) await db.rentals.insert({ orderId, ...r })
}

const isUniqueViolation = (e: unknown) => ((e as { cause?: { code?: string }; code?: string })?.cause?.code ?? (e as { code?: string })?.code) === "23505"

/**
 * Takes stock for an order, on the caller's (transaction) handle. Each dish is decremented in a single conditional UPDATE ("only
 * if enough is left"), so two guests ordering the last portion at once cannot both get it. If any dish falls short it throws
 * StockShortage, and the transaction rolls back whatever was already taken. Dishes without tracked stock are left alone.
 */
export async function reserveStockIn(db: ScopedDb, lines: { itemId: string; qty: number }[]): Promise<Reserved[]> {
  const reserved: Reserved[] = []
  for (const [itemId, qty] of unitsByItem(lines)) {
    const rows = await db.menuItems
      .update(
        {
          stockQuantity: sql`${menuItems.stockQuantity} - ${qty}` as unknown as number,
          isAvailable: sql`${menuItems.stockQuantity} - ${qty} > 0` as unknown as boolean,
        },
        and(eq(menuItems.id, itemId), eq(menuItems.published, true), isNotNull(menuItems.stockQuantity), gte(menuItems.stockQuantity, qty))!,
      )
      .returning({ after: menuItems.stockQuantity })
    if (rows.length === 1) {
      reserved.push({ itemId, qty, after: rows[0].after ?? 0 })
      continue
    }
    // Either stock is not tracked for this dish (fine), or someone else just took it (not fine).
    const [item] = await db.menuItems.select(eq(menuItems.id, itemId), { limit: 1 })
    if (!item || !item.published) throw new StockShortage("This item is no longer available.")
    if (item.stockQuantity !== null) throw new StockShortage(item.stockQuantity <= 0 ? `${item.name} just sold out.` : `Only ${item.stockQuantity} left of ${item.name}.`)
  }
  return reserved
}

/** Puts stock back (a cancelled order) and, with a reason, records it in the audit trail. */
export async function releaseStock(dealerId: string, reserved: Reserved[], reason: string | null, db: ScopedDb = scopedDb(dealerId)) {
  for (const r of reserved) {
    const rows = await db.menuItems
      .update(
        { stockQuantity: sql`${menuItems.stockQuantity} + ${r.qty}` as unknown as number, isAvailable: true },
        and(eq(menuItems.id, r.itemId), isNotNull(menuItems.stockQuantity))!,
      )
      .returning({ after: menuItems.stockQuantity })
    if (reason && rows.length === 1) await db.stockAdjustments.insert({ itemId: r.itemId, delta: r.qty, quantityAfter: rows[0].after ?? 0, reason })
  }
}

/** Records the stock taken by a placed order. */
async function logReserved(db: ScopedDb, reserved: Reserved[], reason: string) {
  for (const r of reserved) await db.stockAdjustments.insert({ itemId: r.itemId, delta: -r.qty, quantityAfter: r.after, reason })
}

/**
 * Puts back exactly what an order took, as recorded when it was placed. Safe to call for an order that took nothing. NOT safe to
 * call twice for the same order: use cancelAndRestock, which claims the order's `stock_released` flag in the same transaction.
 */
export async function releaseOrderStock(dealerId: string, code: string, why: string, db: ScopedDb = scopedDb(dealerId)) {
  const taken = await db.stockAdjustments.select(eq(stockAdjustments.reason, `Order ${code}`))
  await releaseStock(dealerId, taken.filter((a) => a.delta < 0).map((a) => ({ itemId: a.itemId, qty: -a.delta, after: 0 })), `Order ${code} ${why}`, db)
}

export type NewOrder = Omit<typeof orders.$inferInsert, "dealerId" | "code">

/**
 * Places an order: takes the stock, writes the order, and logs what was taken, all in ONE transaction. Either the whole order
 * exists with its stock taken and logged, or nothing happened: a shortage, a failed insert, or a crash at any point leaves the
 * stock exactly as it was. The order code is unique across the system; on a (very rare) collision the whole transaction is run
 * again with a new code, a limited number of times. Nothing here talks to Razorpay: the caller does that after this commits.
 */
export async function placeOrderAtomically(
  dealerId: string,
  input: {
    lines: { itemId: string; qty: number }[]
    order: NewOrder
    couponCode?: string | null
    /** The time a home visit holds. Two bookings can never hold the same time. */
    visit?: Visit
    /** The days a rental order holds its pieces. Rented pieces are not taken from stock: they come back. */
    rentals?: RentalRow[]
  },
  makeCode: () => string = newOrderCode,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  for (let attempt = 0; attempt < (input.visit ? 10 : 5); attempt++) {
    const code = makeCode()
    try {
      await scopedTransaction(dealerId, async (db) => {
        const reserved = await reserveStockIn(db, input.lines)
        if (input.visit || input.rentals?.length) {
          const [order] = await db.orders.insert({ ...input.order, code }).returning({ id: orders.id })
          if (input.visit) await holdTime(db, order.id, input.visit)
          if (input.rentals?.length) await holdRentalDays(db, order.id, input.rentals)
        } else await db.orders.insert({ ...input.order, code })
        await logReserved(db, reserved, `Order ${code}`)
        if (input.couponCode) await db.coupons.update({ usedCount: sql`${coupons.usedCount} + 1` as unknown as number }, eq(coupons.code, input.couponCode))
      })
      return { ok: true, code }
    } catch (error) {
      if (error instanceof StockShortage) return { ok: false, error: error.message }
      if (input.visit && isTimeTaken(error)) return { ok: false, error: TIME_TAKEN }
      if (input.visit && isDeadlock(error)) continue // nothing was saved: the next try finds the time taken, or free
      if (isUniqueViolation(error)) continue // the transaction rolled back, stock included: try again with a new code
      throw error
    }
  }
  throw new Error("could not find a free order code")
}

/**
 * Cancels an order that is still in one of the `from` statuses and gives its stock back, exactly once, in ONE transaction. The
 * cancel is a conditional update that also claims `stock_released`, so of any number of simultaneous callers (two staff members,
 * a guest and the expiry job) exactly one wins and restocks; the others get false and change nothing. A crash leaves either the
 * old state or the finished one, never "cancelled but the stock is gone".
 */
export async function cancelAndRestock(
  dealerId: string,
  ref: { id: string } | { code: string },
  from: string[],
  why: string,
  set: { updatedAt?: Date } = {},
): Promise<boolean> {
  // Cancelling an order that was never paid for tells the customer nothing. Checked before the transaction opens.
  const update = from.includes("pending_payment") ? null : updateForChange(from[0] ?? "", "cancelled", "")
  const notify = update !== null && (await whatsappActive(dealerId))
  let visit = false
  const cancelled = await scopedTransaction(dealerId, async (db, savepoint) => {
    const claimed = await db.orders
      .update(
        { status: "cancelled", stockReleased: true, updatedAt: set.updatedAt ?? new Date() },
        and("id" in ref ? eq(orders.id, ref.id) : eq(orders.code, ref.code), inArray(orders.status, from), eq(orders.stockReleased, false))!,
      )
      .returning({ id: orders.id, code: orders.code, fulfilment: orders.fulfilment })
    if (claimed.length !== 1) return false
    await releaseOrderStock(dealerId, claimed[0].code, why, db)
    visit = claimed[0].fulfilment === "visit"
    if (visit) await freeTime(db, claimed[0].id)
    // A cancelled rental gives its days back.
    await db.rentals.update({ isActive: false }, and(eq(rentals.orderId, claimed[0].id), eq(rentals.isActive, true))!)
    if (notify) await queueSafely(savepoint, claimed[0].id, "cancelled")
    return true
  })
  if (cancelled && visit) syncBookingsSoon(dealerId)
  return cancelled
}

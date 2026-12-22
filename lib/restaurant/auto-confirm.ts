import { and, eq, inArray } from "drizzle-orm"

import { audit } from "../core/audit"
import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { menuItems, orders, stockAdjustments } from "../db/schema"
import { scopedDb, scopedTransaction, type ScopedDb } from "../db/scoped"
import { pincodeCentre } from "../core/geo/geocode"
import { syncBookingsSoon } from "../experts/google-sync"
import { bookingRules } from "../experts/store"
import { dealerServiceArea } from "../tenant/settings"
import { checkRadius, readServiceArea } from "./service-area"
import { orderStockProblems } from "./stock"
import { pushNewOrderSoon } from "../push/new-order"
import { sendBookingAlertSoon } from "../vendor-messages/booking-alert"
import { queueSafely, whatsappActive } from "../whatsapp/queue"

type OrderRow = typeof orders.$inferSelect

const BOT = { actorType: "system", actorId: "stock-bot" } as const

/** Checks one order against inventory as it is right now. Reads only; it never takes or returns stock. */
export async function checkOrderStock(db: ScopedDb, order: Pick<OrderRow, "code" | "lines">): Promise<string[]> {
  const ids = [...new Set(order.lines.map((l) => l.itemId))]
  const items = ids.length ? await db.menuItems.select(inArray(menuItems.id, ids)) : []
  // What placing the order took, as recorded by placeOrderAtomically.
  const taken = await db.stockAdjustments.select(eq(stockAdjustments.reason, `Order ${order.code}`))
  const reserved = new Map<string, number>()
  for (const a of taken) if (a.delta < 0) reserved.set(a.itemId, (reserved.get(a.itemId) ?? 0) - a.delta)
  return orderStockProblems(order.lines, items, reserved)
}

export type AutoConfirmResult = { outcome: "preparing" | "confirmed" } | { outcome: "held"; problems: string[] } | { outcome: "skipped" }

const TOO_FAR_TO_TELL = "We could not check how far away this is. Look at the address before you confirm."

/**
 * Whether a visit is surely within the distance the owner travels. Checkout lets a booking through when the map service does not
 * answer, which is fine for a person to look at but not to promise: nobody should be sent across the country by a failed lookup.
 * A saved point was already checked against the range at checkout.
 */
async function withinReach(dealerId: string, order: OrderRow): Promise<boolean> {
  const area = readServiceArea(await dealerServiceArea(dealerId))
  if (!area || area.radiusKm === null || order.latitude !== null) return true
  return checkRadius(area, order.pincode ? await pincodeCentre(order.pincode) : null)?.within ?? false
}

/**
 * The stock bot. Once an order reaches the shop (status `new`), it checks every line against inventory. If all are covered,
 * the order is confirmed and goes straight to `preparing`; otherwise it stays `new` for a person to decide. Every later step
 * is manual. A home visit holds its time instead of stock, so it is only confirmed, and only when the owner accepts bookings
 * automatically. Safe to run more than once, or while staff act on the order: the move only happens while it is still `new`.
 */
export async function autoConfirmOrder(dealerId: string, code: string, now = new Date()): Promise<AutoConfirmResult> {
  const notify = await whatsappActive(dealerId)
  // Asked before the transaction opens, because it can call the map service.
  const [visiting] = await scopedDb(dealerId).orders.select(and(eq(orders.code, code), eq(orders.fulfilment, "visit"), eq(orders.status, "new")), { limit: 1 })
  if (visiting && !(await withinReach(dealerId, visiting))) return { outcome: "held", problems: [TOO_FAR_TO_TELL] }
  return scopedTransaction(dealerId, async (db, savepoint): Promise<AutoConfirmResult> => {
    const [order] = await db.orders.select(eq(orders.code, code), { limit: 1 })
    if (!order || order.status !== "new") return { outcome: "skipped" }
    if (order.paymentMethod === "online" && order.paymentStatus !== "paid") return { outcome: "skipped" }

    const visit = order.fulfilment === "visit"
    // An influencer reads the brief and decides whether to work with the brand, so online work always waits for a person.
    if (order.fulfilment === "online") return { outcome: "skipped" }
    if (visit && !(await bookingRules(dealerId)).autoConfirm) return { outcome: "skipped" }
    const to = visit ? "confirmed" : "preparing"

    const problems = await checkOrderStock(db, order)
    if (problems.length > 0) {
      await audit(db, { ...BOT, action: "order.auto_confirm_held", entity: "order", entityId: order.id, diff: { problems } })
      return { outcome: "held", problems }
    }
    const moved = await db.orders
      .update({ status: to, updatedAt: now }, and(eq(orders.id, order.id), eq(orders.status, "new"))!)
      .returning({ id: orders.id })
    if (moved.length !== 1) return { outcome: "skipped" }
    // The bot goes straight from new to preparing: for the customer, that is the confirmation.
    if (notify) await queueSafely(savepoint, order.id, "confirmed")
    await audit(db, { ...BOT, action: "order.auto_confirmed", entity: "order", entityId: order.id, diff: { status: visit ? ["new", "confirmed"] : ["new", "confirmed", "preparing"] } })
    return { outcome: to }
  })
}

/**
 * What the places that release an order call, after it is committed. It never throws: the order is already placed (and maybe
 * paid), so if the bot fails the order simply stays `new` and staff confirm it by hand.
 */
export async function runStockBot(dealerId: string, code: string): Promise<void> {
  try {
    const r = await autoConfirmOrder(dealerId, code)
    if (r.outcome === "held") countMetric("order_auto_confirm_held")
  } catch (error) {
    countMetric("order_auto_confirm_failed")
    console.error(`stock bot failed: ${safeErrorMessage(error)}`)
  }
  // A new booking shows in the owner's Google Calendar, confirmed or not.
  syncBookingsSoon(dealerId)
  // After the bot, so the alerts say whether the order still needs someone.
  sendBookingAlertSoon(dealerId, code)
  pushNewOrderSoon(dealerId, code)
}

/** For the order page: why a still-new order is waiting. Computed live, so it clears once inventory is fixed. */
export async function heldReasons(dealerId: string, order: OrderRow): Promise<string[]> {
  if (order.status !== "new" || order.fulfilment === "online") return []
  if (order.fulfilment !== "visit") return checkOrderStock(scopedDb(dealerId), order)
  const area = readServiceArea(await dealerServiceArea(dealerId))
  return area && area.radiusKm !== null && order.latitude === null && (await bookingRules(dealerId)).autoConfirm ? [TOO_FAR_TO_TELL] : []
}

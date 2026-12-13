import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm"

import { billingState, effectivePlanKey } from "../billing/state"
import { scopedDb } from "../db/scoped"
import { erpConnections, erpItemLinks, erpOrderExports, menuCategories, menuItems, orders, type ErpSyncCounts } from "../db/schema"
import { catalogueLimit, type PlanKey } from "../plans"
import { safeErrorMessage } from "../core/safe-error"
import { gstIncluded } from "../restaurant/orders"
import { adapterFor } from "./adapters"
import { buildMatchIndex, categoryNameFor, hasCandidates, matchItem, newShopItem, pendingUnits, planItemUpdate, type ShopItem } from "./apply"
import { erpProfile, isAgentProvider } from "./profiles"
import { connectionShop, readCredentials, writeCredentials, type ConnectionRow } from "./store"
import { ErpError, type AdapterContext, type ErpItem, type ErpOrder } from "./types"

export type SyncTrigger = "schedule" | "webhook" | "manual" | "api" | "agent"

/** Where a connection's reading stands, kept in erp_connections.cursor. */
type CursorState = { page: string | null; memo: string | null; baselineAt: string | null }

const readCursor = (raw: string | null): CursorState => {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<CursorState>) : {}
    return { page: v.page ?? null, memo: v.memo ?? null, baselineAt: v.baselineAt ?? null }
  } catch {
    return { page: null, memo: null, baselineAt: null }
  }
}

const zero = (): ErpSyncCounts => ({ read: 0, updated: 0, created: 0, unmatched: 0, ordersSent: 0, ordersFailed: 0 })

/** Orders that hold stock: everything not cancelled. pending_payment holds stock until it expires. */
const holdsStock = ne(orders.status, "cancelled")
/** Orders worth sending to the ERP: the shop has accepted them. */
const SENDABLE = ["confirmed", "preparing", "ready", "out_for_delivery", "completed"]
const MAX_ORDER_ATTEMPTS = 5

const pushesOrders = (row: ConnectionRow) => !!adapterFor(row.provider)?.pushOrder && !!erpProfile(row.provider)?.pushesOrders && row.settings.pushOrders !== false
/** The ERP learns of each order one by one: Tany sends it, or (Tany API, a shop computer) the ERP side fetches it and acknowledges it. */
const tracksOrders = (row: ConnectionRow) =>
  pushesOrders(row) || row.provider === "tany_api" || (isAgentProvider(row.provider) && !!erpProfile(row.provider)?.pushesOrders && row.settings.pushOrders !== false)

/**
 * Units held by online orders the ERP has not counted yet. With order sending on, those are orders since connecting that
 * were not sent. Without it (a pasted sheet), they are orders since the sheet last changed: the sheet is assumed to include
 * every sale made before its last edit.
 */
async function heldUnits(row: ConnectionRow, baselineAt: Date): Promise<Map<string, number>> {
  const db = scopedDb(row.dealerId)
  const since = tracksOrders(row) ? row.connectedAt : baselineAt
  const recent = await db.orders.select(and(gte(orders.createdAt, since), holdsStock))
  if (!recent.length) return new Map()
  const known = tracksOrders(row)
    ? new Set((await db.erpOrderExports.select(and(eq(erpOrderExports.connectionId, row.id), inArray(erpOrderExports.status, ["sent", "cancel_sent"])))).map((e) => e.orderId))
    : new Set<string>()
  return pendingUnits(recent, known)
}

/** Applies one page of ERP items to the shop. Returns what changed. */
/**
 * Adds products for new ERP items: within the plan's product limit and only while the shop has access, each in the category
 * named after its ERP group (made when missing). Set up once per sync, on the first new item.
 */
async function productMaker(row: ConnectionRow) {
  const db = scopedDb(row.dealerId)
  const dealer = await connectionShop(row)
  const limit = dealer ? catalogueLimit(dealer.industry, effectivePlanKey(dealer) as PlanKey) : 0
  const access = dealer ? billingState(dealer).hasAccess : false
  let count = await db.menuItems.count()
  const categories = new Map((await db.menuCategories.select()).map((c) => [c.name.toLowerCase(), c.id]))
  let nextSort = categories.size

  async function categoryFor(group: string | undefined): Promise<string | null> {
    const name = categoryNameFor(group)
    if (!name) return null
    const known = categories.get(name.toLowerCase())
    if (known) return known
    const [made] = await db.menuCategories.insert({ name, sortOrder: nextSort++ }).onConflictDoNothing().returning({ id: menuCategories.id })
    const id = made?.id ?? (await db.menuCategories.select(eq(menuCategories.name, name), { limit: 1 }))[0]?.id ?? null
    if (id) categories.set(name.toLowerCase(), id)
    return id
  }

  /** The new product's id, or null when the plan or the shop's access does not allow another one. */
  return async (item: ErpItem): Promise<string | null> => {
    if (!access || (limit !== null && count >= limit)) return null
    const [made] = await db.menuItems.insert(newShopItem(item, await categoryFor(item.group))).returning({ id: menuItems.id })
    count++
    return made.id
  }
}

export async function applyItems(row: ConnectionRow, items: ErpItem[], held: Map<string, number>, counts: ErpSyncCounts): Promise<void> {
  if (!items.length) return
  const db = scopedDb(row.dealerId)
  counts.read += items.length
  const ids = items.map((i) => i.externalId)
  const links = new Map((await db.erpItemLinks.select(and(eq(erpItemLinks.connectionId, row.id), inArray(erpItemLinks.externalId, ids)))).map((l) => [l.externalId, l]))

  const needsMatch = items.some((i) => !links.get(i.externalId)?.itemId && !links.get(i.externalId)?.ignored)
  const shop = new Map<string, ShopItem>()
  const wanted = [...links.values()].map((l) => l.itemId).filter((x): x is string => !!x)
  // Matching needs every product; otherwise only the linked ones are read.
  const rows = needsMatch ? await db.menuItems.select() : wanted.length ? await db.menuItems.select(inArray(menuItems.id, wanted)) : []
  for (const r of rows) shop.set(r.id, { id: r.id, name: r.name, price: r.price, compareAtPrice: r.compareAtPrice, stockQuantity: r.stockQuantity, isAvailable: r.isAvailable, details: r.details ?? {} })
  const index = needsMatch ? buildMatchIndex([...shop.values()], new Set((await db.erpItemLinks.select(and(eq(erpItemLinks.connectionId, row.id), sql`${erpItemLinks.itemId} is not null`))).map((l) => l.itemId!))) : null

  const now = new Date()
  let make: Awaited<ReturnType<typeof productMaker>> | null = null
  for (const item of items) {
    let link = links.get(item.externalId)
    let itemId = link?.itemId ?? null
    let matchedBy = link?.matchedBy ?? null
    let justMade = false
    if (!itemId && !link?.ignored && index) {
      itemId = matchItem(item, index)
      if (itemId) matchedBy = "auto"
      else if (row.settings.createMissing !== false && !hasCandidates(item, index)) {
        make ??= await productMaker(row)
        itemId = await make(item)
        if (itemId) {
          matchedBy = "created"
          justMade = true
          counts.created++
        } else counts.notAdded = (counts.notAdded ?? 0) + 1
      }
    }
    const values = { externalCode: item.code.slice(0, 120), externalName: item.name.slice(0, 200), itemId, matchedBy, lastPrice: item.price ?? null, lastMrp: item.mrp ?? null, lastStock: typeof item.stock === "number" ? item.stock : null, lastSeenAt: now }
    if (link) await db.erpItemLinks.update(values, eq(erpItemLinks.id, link.id))
    else {
      ;[link] = await db.erpItemLinks.insert({ connectionId: row.id, externalId: item.externalId.slice(0, 200), ...values }).onConflictDoUpdate({ target: [erpItemLinks.connectionId, erpItemLinks.externalId], set: values }).returning()
    }
    if (link?.ignored) continue
    if (!itemId) {
      counts.unmatched++
      continue
    }
    const current = shop.get(itemId)
    // A product made just now already has the ERP's figures. One made earlier is kept up to date like any other.
    if (!current || justMade) continue
    let patch = planItemUpdate(current, item, held.get(itemId) ?? 0, row.settings.safetyStock ?? 0)
    // Added without a selling price, so kept hidden: it goes live once the ERP gives it one.
    const goLive = !!current.details.awaitingPrice && (patch?.price ?? current.price) > 0
    if (goLive) patch = { ...patch, details: { ...(patch?.details ?? current.details), awaitingPrice: undefined } }
    if (!patch) continue
    await db.menuItems.update(goLive ? { ...patch, published: true } : patch, eq(menuItems.id, itemId))
    if (patch.stockQuantity !== undefined && patch.stockQuantity !== null) {
      const delta = patch.stockQuantity - (current.stockQuantity ?? 0)
      if (delta !== 0) await db.stockAdjustments.insert({ itemId, delta, quantityAfter: patch.stockQuantity, reason: `Synced from ${erpProfile(row.provider)?.label ?? "ERP"}` })
    }
    shop.set(itemId, { ...current, ...patch })
    counts.updated++
  }
}

/** Builds what the ERP is sent for one order, or says which product is not linked yet. */
async function erpOrder(row: ConnectionRow, order: typeof orders.$inferSelect): Promise<ErpOrder | string> {
  const db = scopedDb(row.dealerId)
  const ids = [...new Set(order.lines.map((l) => l.itemId))]
  const links = new Map((await db.erpItemLinks.select(and(eq(erpItemLinks.connectionId, row.id), inArray(erpItemLinks.itemId, ids)))).map((l) => [l.itemId!, l]))
  const lines = []
  for (const line of order.lines) {
    const link = links.get(line.itemId)
    if (!link) return `"${line.name}" is not linked to an item in your ERP. Link it under Items, then send again.`
    lines.push({ externalId: link.externalId, code: link.externalCode, name: line.portion ? `${line.name} (${line.portion})` : line.name, qty: line.qty, price: line.price })
  }
  return {
    orderId: order.id,
    code: order.code,
    createdAt: order.createdAt,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    fulfilment: order.fulfilment,
    lines,
    deliveryFee: order.deliveryFee,
    discount: order.discount,
    total: order.total,
    pricesIncludeGst: gstIncluded(order),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
  }
}

/** Sends accepted orders not yet in the ERP, and cancels the ones cancelled after sending. Idempotent: see findOrder. */
async function pushOrders(row: ConnectionRow, ctx: AdapterContext, counts: ErpSyncCounts, deadline: number) {
  const adapter = adapterFor(row.provider)!
  const db = scopedDb(row.dealerId)
  // Accepted orders not sent yet (or failed with tries left), and cancelled orders that were sent. Oldest first.
  const settled = sql`exists (select 1 from erp_order_exports e where e.order_id = ${orders.id} and e.connection_id = ${row.id} and (e.status in ('sent', 'cancel_sent', 'skipped') or e.attempts >= ${MAX_ORDER_ATTEMPTS}))`
  const sentOnce = sql`exists (select 1 from erp_order_exports e where e.order_id = ${orders.id} and e.connection_id = ${row.id} and e.status = 'sent')`
  const candidates = await db.orders.select(
    and(gte(orders.createdAt, row.connectedAt), sql`((${inArray(orders.status, SENDABLE)} and not ${settled}) or (${orders.status} = 'cancelled' and ${sentOnce}))`),
    { orderBy: [asc(orders.createdAt)], limit: 25 },
  )
  if (!candidates.length) return
  const exports = new Map((await db.erpOrderExports.select(and(eq(erpOrderExports.connectionId, row.id), inArray(erpOrderExports.orderId, candidates.map((o) => o.id))))).map((e) => [e.orderId, e]))

  for (const order of candidates) {
    if (Date.now() > deadline) break
    const done = exports.get(order.id)
    const now = new Date()

    if (order.status === "cancelled") {
      if (done?.status !== "sent" || !done.externalId || !adapter.cancelOrder) continue
      try {
        await adapter.cancelOrder(ctx, { externalId: done.externalId, number: done.externalNumber ?? "" })
        await db.erpOrderExports.update({ status: "cancel_sent", lastError: null, updatedAt: now }, eq(erpOrderExports.id, done.id))
      } catch (error) {
        if (error instanceof ErpError && error.kind === "auth") throw error
        await db.erpOrderExports.update({ lastError: friendly(error), updatedAt: now }, eq(erpOrderExports.id, done.id))
      }
      continue
    }

    if (done && (done.status === "sent" || done.status === "cancel_sent" || done.status === "skipped")) continue
    if (done && done.attempts >= MAX_ORDER_ATTEMPTS) continue

    const payload = await erpOrder(row, order)
    const base = { connectionId: row.id, orderId: order.id }
    if (typeof payload === "string") {
      await db.erpOrderExports.insert({ ...base, status: "failed", attempts: MAX_ORDER_ATTEMPTS, lastError: payload, updatedAt: now }).onConflictDoUpdate({ target: [erpOrderExports.connectionId, erpOrderExports.orderId], set: { status: "failed", attempts: MAX_ORDER_ATTEMPTS, lastError: payload, updatedAt: now } })
      counts.ordersFailed++
      continue
    }
    try {
      const posted = (await adapter.findOrder?.(ctx, order.code)) ?? (await adapter.pushOrder!(ctx, payload))
      const set = { status: "sent", externalId: posted.externalId, externalNumber: posted.number, lastError: null, sentAt: now, updatedAt: now, attempts: (done?.attempts ?? 0) + 1 }
      await db.erpOrderExports.insert({ ...base, ...set }).onConflictDoUpdate({ target: [erpOrderExports.connectionId, erpOrderExports.orderId], set })
      counts.ordersSent++
    } catch (error) {
      if (error instanceof ErpError && error.kind === "auth") throw error
      const set = { status: "failed", lastError: friendly(error), attempts: (done?.attempts ?? 0) + 1, updatedAt: now }
      await db.erpOrderExports.insert({ ...base, ...set }).onConflictDoUpdate({ target: [erpOrderExports.connectionId, erpOrderExports.orderId], set })
      counts.ordersFailed++
    }
  }
}

const friendly = (error: unknown) => (error instanceof ErpError ? error.message : "Something went wrong. Tany will try again.").slice(0, 300)

export type SyncOutcome = { ok: boolean; counts: ErpSyncCounts; message: string; finished: boolean }

/**
 * One sync of one connection, within `budgetMs`: reads the ERP from where the last run stopped, applies items, sends orders,
 * and records the run. Never throws for an ERP's own failure: that is the outcome, shown to the owner.
 */
export async function syncConnection(row: ConnectionRow, trigger: SyncTrigger, budgetMs = 20_000): Promise<SyncOutcome> {
  const started = new Date()
  const deadline = Date.now() + budgetMs
  const db = scopedDb(row.dealerId)
  const counts = zero()
  const adapter = adapterFor(row.provider)
  const state = readCursor(row.cursor)
  let finished = false
  let message = ""
  let ok = true
  let needsOwner = false

  try {
    if (!adapter) throw new ErpError("This software cannot be synced yet.", "auth")
    const ctx: AdapterContext = {
      dealerId: row.dealerId,
      credentials: readCredentials(row),
      settings: row.settings,
      async saveCredentials(next) {
        ctx.credentials = next
        await writeCredentials(row.dealerId, row.id, next)
      },
    }

    if (row.settings.pullItems !== false) {
      const baselineAt = state.baselineAt ? new Date(state.baselineAt) : row.connectedAt
      const held = await heldUnits(row, baselineAt)
      do {
        const page = await adapter.pull(ctx, state.page, state.memo)
        if (!page.unchanged) await applyItems(row, page.items, held, counts)
        state.page = page.next
        if (!page.next) {
          finished = true
          if (!page.unchanged) state.baselineAt = new Date().toISOString()
          state.memo = page.memo ?? null
        }
      } while (state.page && Date.now() < deadline)
    } else finished = true

    if (pushesOrders(row) && Date.now() < deadline) await pushOrders(row, ctx, counts, deadline)
    message = summary(counts, finished)
  } catch (error) {
    ok = false
    needsOwner = error instanceof ErpError && error.kind === "auth"
    message = error instanceof ErpError ? error.message : "Something went wrong. Tany will try again."
    if (!(error instanceof ErpError)) console.error(`erp sync ${row.provider} failed: ${safeErrorMessage(error)}`)
  }

  const now = new Date()
  const failures = ok ? 0 : row.failures + 1
  await db.erpConnections.update(
    {
      cursor: JSON.stringify(state),
      lastSyncAt: now,
      ...(ok ? { lastSuccessAt: now, lastError: null } : { lastError: message.slice(0, 300) }),
      failures,
      status: needsOwner || failures >= 6 ? "needs_attention" : row.status === "paused" ? "paused" : "connected",
      // A read cut short by the time budget asks for the next run straight away.
      syncRequestedAt: ok && !finished ? now : null,
      updatedAt: now,
    },
    eq(erpConnections.id, row.id),
  )
  // Quiet runs (nothing read, nothing sent, no error) are not recorded, so the history shows what happened.
  if (!ok || trigger !== "schedule" || counts.read || counts.ordersSent || counts.ordersFailed)
    await db.erpSyncRuns.insert({ connectionId: row.id, trigger, ok, counts, message: message.slice(0, 300), startedAt: started, finishedAt: now })
  return { ok, counts, message, finished }
}

function summary(c: ErpSyncCounts, finished: boolean) {
  const parts = [`${c.read} item(s) read`, `${c.updated} updated`]
  if (c.created) parts.push(`${c.created} added`)
  if (c.unmatched) parts.push(`${c.unmatched} to match`)
  if (c.notAdded) parts.push(`${c.notAdded} new item(s) not added: your plan allows no more products`)
  if (c.ordersSent) parts.push(`${c.ordersSent} order(s) sent`)
  if (c.ordersFailed) parts.push(`${c.ordersFailed} order(s) not sent`)
  return parts.join(", ") + (finished ? "" : ". Continuing on the next run.")
}

/** Items pushed through the Tany API: applied like a sync page, against the shop's tany_api connection. */
/** A push that could not be read (an export file without headings): the owner sees why, and the shop keeps its stock. */
export async function recordPushFailure(row: ConnectionRow, message: string, trigger: "api" | "agent" = "agent") {
  const now = new Date()
  const db = scopedDb(row.dealerId)
  await db.erpConnections.update({ lastSyncAt: now, lastError: message, updatedAt: now }, eq(erpConnections.id, row.id))
  await db.erpSyncRuns.insert({ connectionId: row.id, trigger, ok: false, counts: zero(), message, startedAt: now, finishedAt: now })
}

/**
 * Items pushed by an ERP or a shop computer. `baselineAt` matters only where Tany does not track orders one by one (a stock
 * report from Busy, Marg and the like): the report is taken to include every sale made before it was saved, so only orders
 * since then are held back.
 */
export async function applyPushedItems(row: ConnectionRow, items: ErpItem[], trigger: "api" | "agent" = "api", baselineAt: Date = row.connectedAt): Promise<ErpSyncCounts> {
  const counts = zero()
  const started = new Date()
  const held = await heldUnits(row, baselineAt)
  await applyItems(row, items, held, counts)
  const now = new Date()
  const db = scopedDb(row.dealerId)
  await db.erpConnections.update({ lastSyncAt: now, lastSuccessAt: now, lastError: null, failures: 0, updatedAt: now }, eq(erpConnections.id, row.id))
  await db.erpSyncRuns.insert({ connectionId: row.id, trigger, ok: true, counts, message: summary(counts, true), startedAt: started, finishedAt: now })
  return counts
}

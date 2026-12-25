/**
 * Tells a shop's phones and computers that an order came in, even when Tany is closed on them.
 *
 * It goes out right after the order is real: placed with cash, or paid for. An order nobody could be told about then is tried again by
 * the vendor-messages job for a quarter of an hour. An order is announced once. Nothing here can stop or slow an order.
 */
import { and, asc, eq, gt, inArray } from "drizzle-orm"
import { after } from "next/server"

import { safeErrorMessage } from "../core/safe-error"
import { unscopedDb } from "../db/client"
import { appointments, dealers, orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { type Deps, PUSH_WINDOW_MS, announceOnce, notAnnounced } from "./announce"
import { pushTableMissing } from "./devices"
import { newOrderPush } from "./message"
import { vapidKeys } from "./web-push"

export { PUSH_WINDOW_MS }
const PER_RUN = 20
const BUDGET_MS = 8_000
const LIVE = ["new", "confirmed", "preparing"] as const

async function announce(dealerId: string, order: typeof orders.$inferSelect, now: Date, deps: Deps): Promise<string> {
  if (!(LIVE as readonly string[]).includes(order.status)) return "nothing to send"
  const db = scopedDb(dealerId)
  if ((await db.pushDevices.count()) === 0) return "no devices"
  const [shop] = await unscopedDb.select({ name: dealers.displayName }).from(dealers).where(eq(dealers.id, dealerId)).limit(1)
  if (!shop) return "nothing to send"
  const [visit] = order.fulfilment === "visit" ? await db.appointments.select(eq(appointments.orderId, order.id), { limit: 1 }) : []
  const payload = newOrderPush({ id: dealerId, name: shop.name }, { ...order, startsAt: visit?.startsAt ?? null })

  return announceOnce(dealerId, "order", order.id, payload, now, deps)
}

/** One order, now. */
export async function pushNewOrder(dealerId: string, code: string, now = new Date(), deps: Deps = {}): Promise<string> {
  if (!vapidKeys()) return "push is not set up"
  try {
    const [order] = await scopedDb(dealerId).orders.select(eq(orders.code, code), { limit: 1 })
    return order ? await announce(dealerId, order, now, deps) : "nothing to send"
  } catch (error) {
    if (pushTableMissing(error)) return "push needs migration 0063"
    throw error
  }
}

/** Called once an order is real. It runs after the customer has their answer, and never throws. */
export function pushNewOrderSoon(dealerId: string, code: string): void {
  if (!vapidKeys()) return
  const run = () => pushNewOrder(dealerId, code).then(() => {}, (error) => console.error(`new order alert not sent: ${safeErrorMessage(error)}`))
  try {
    after(run)
  } catch {
    void run() // outside a request
  }
}

/** The newest orders whose shop asked for alerts and was not told yet. */
export async function pushWaitingOrders(now = new Date(), deps: Deps = {}): Promise<string> {
  if (!vapidKeys()) return "push is not set up"
  const started = Date.now()
  try {
    const waiting = await unscopedDb
      .select()
      .from(orders)
      .where(and(
        gt(orders.createdAt, new Date(now.getTime() - PUSH_WINDOW_MS)), inArray(orders.status, [...LIVE]),
        notAnnounced("order", orders),
      ))
      .orderBy(asc(orders.createdAt))
      .limit(PER_RUN)
    let done = 0
    for (const order of waiting) {
      if (Date.now() - started > BUDGET_MS) break
      try {
        await announce(order.dealerId, order, now, deps)
        done++
      } catch (error) {
        console.error(`new order alert failed for one shop: ${safeErrorMessage(error)}`)
      }
    }
    return done ? `${done} late order alerts` : "no order alerts"
  } catch (error) {
    if (pushTableMissing(error)) return "push needs migration 0063"
    throw error
  }
}

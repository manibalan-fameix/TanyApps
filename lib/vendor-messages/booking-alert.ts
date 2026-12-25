/**
 * Tells a TanyExpert owner on WhatsApp that a booking came in, from Tany's own number. Off unless VENDOR_MESSAGES_ENABLED is "true".
 *
 * It goes out right after the booking is placed (or paid for). What could not be sent then, because the number or the template was not
 * ready, is tried again by the vendor-messages job for an hour. One booking never gets two alerts.
 */
import { and, asc, eq, gt, inArray, notExists, sql } from "drizzle-orm"
import { after } from "next/server"

import { safeErrorMessage } from "../core/safe-error"
import { unscopedDb } from "../db/client"
import { appointments, dealerUsers, dealers, notifications, orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { BOOKING_ALERT_WINDOW_MS, newBookingMessage } from "./messages"
import { BUDGET_MS, type Deps, PER_RUN, ownerNumber, sendOnce, vendorSending } from "./send"

const keyFor = (orderId: string) => `vendor:new_booking:${orderId}`

type Sending = Exclude<ReturnType<typeof vendorSending>, { off: string }>

async function alertFor(sending: Sending, dealerId: string, orderId: string, now: Date, deps: Deps) {
  const db = scopedDb(dealerId)
  const [order] = await db.orders.select(eq(orders.id, orderId), { limit: 1 })
  if (!order || now.getTime() - order.createdAt.getTime() > BOOKING_ALERT_WINDOW_MS) return null
  const [business] = await unscopedDb
    .select({ name: dealers.displayName, ownerId: dealerUsers.userId })
    .from(dealers)
    .innerJoin(dealerUsers, and(eq(dealerUsers.dealerId, dealers.id), eq(dealerUsers.role, "owner")))
    .where(and(eq(dealers.id, dealerId), eq(dealers.industry, "experts")))
    .orderBy(asc(dealerUsers.userId))
    .limit(1)
  if (!business) return null
  const [visit] = await db.appointments.select(eq(appointments.orderId, order.id), { limit: 1 })
  const message = newBookingMessage(business.name, { ...order, startsAt: visit?.startsAt ?? null })
  const phone = message && (await ownerNumber(business.ownerId, "experts", sending.allowed))
  return message && phone ? sendOnce(sending.workspace, dealerId, phone, "new_booking", keyFor(order.id), message, now, deps.deliver) : null
}

/** One booking, now. */
export async function sendBookingAlert(dealerId: string, code: string, now = new Date(), deps: Deps = {}): Promise<string> {
  const sending = vendorSending()
  if ("off" in sending) return sending.off
  const [order] = await scopedDb(dealerId).orders.select(eq(orders.code, code), { limit: 1 })
  return (order && (await alertFor(sending, dealerId, order.id, now, deps))) || "nothing to send"
}

/** Called once a booking is real. It runs after the customer has their answer, and never throws: a booking stands without its alert. */
export function sendBookingAlertSoon(dealerId: string, code: string): void {
  if ("off" in vendorSending()) return
  const run = () => sendBookingAlert(dealerId, code).then(() => {}, (error) => console.error(`booking alert not sent: ${safeErrorMessage(error)}`))
  try {
    after(run)
  } catch {
    void run() // outside a request, such as a scheduled job
  }
}

/** The bookings of the last hour whose owner was not told yet. */
export async function sendWaitingBookingAlerts(now = new Date(), deps: Deps = {}): Promise<string> {
  const sending = vendorSending()
  if ("off" in sending) return sending.off
  const clock = deps.clock ?? Date.now
  const started = clock()
  const waiting = await unscopedDb
    .select({ id: orders.id, dealerId: orders.dealerId })
    .from(orders)
    .innerJoin(dealers, and(eq(dealers.id, orders.dealerId), eq(dealers.industry, "experts")))
    .where(and(
      inArray(orders.fulfilment, ["visit", "online"]), inArray(orders.status, ["new", "confirmed"]), gt(orders.createdAt, new Date(now.getTime() - BOOKING_ALERT_WINDOW_MS)),
      notExists(unscopedDb.select({ one: sql`1` }).from(notifications).where(and(eq(notifications.dealerId, orders.dealerId), eq(notifications.dedupeKey, sql`'vendor:new_booking:' || ${orders.id}::text`)))),
    ))
    .orderBy(asc(orders.createdAt))
    .limit(PER_RUN)
  let [sent, other] = [0, 0]
  for (const row of waiting) {
    if (clock() - started > BUDGET_MS) break
    try {
      const kind = await alertFor(sending, row.dealerId, row.id, now, deps)
      if (kind === "sent") sent++
      else if (kind) other++
    } catch (error) {
      other++
      console.error(`booking alert failed for one business: ${safeErrorMessage(error)}`)
    }
  }
  return sent + other ? `${sent} booking alerts sent, ${other} not` : "no booking alerts"
}

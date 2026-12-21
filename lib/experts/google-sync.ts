import { and, asc, eq, gt, inArray } from "drizzle-orm"
import { after } from "next/server"

import { safeErrorMessage } from "../core/safe-error"
import { appointments, orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { adminUrl } from "../env"
import { blockedEvent, ownerEvent } from "./events"
import { GoogleError, createBookingsCalendar, googleAccess, googleCalendarConfig, matchBookings } from "./google"
import { googleLink, saveGoogleLink } from "./store"

const DAY = 86_400_000

/** Writes a business's bookings and blocked times to the calendar Tany keeps in the owner's Google account. Does nothing when none is connected. */
export async function syncBookings(dealerId: string, now = Date.now()): Promise<void> {
  const config = googleCalendarConfig()
  const link = config && (await googleLink(dealerId))
  if (!config || !link) return
  const from = now - DAY
  const db = scopedDb(dealerId)
  const held = await db.appointments.select(and(eq(appointments.isActive, true), gt(appointments.endsAt, new Date(from))), { orderBy: [asc(appointments.startsAt)] })
  const ids = held.flatMap((a) => (a.orderId ? [a.orderId] : []))
  const booked = new Map((ids.length ? await db.orders.select(inArray(orders.id, ids)) : []).map((o) => [o.id, o]))
  const events = held.flatMap((a) => {
    if (!a.orderId) return [blockedEvent(a)]
    const order = booked.get(a.orderId)
    // Not a booking until it is paid for.
    return order && order.status !== "pending_payment" ? [ownerEvent(a, order, adminUrl(`/orders/${order.id}`))] : []
  })
  const access = await googleAccess(config, link.refreshToken)
  try {
    await matchBookings(access, link.calendarId, events, from)
  } catch (error) {
    if (!(error instanceof GoogleError) || (error.status !== 404 && error.status !== 410)) throw error
    // The owner deleted the calendar in Google. Disconnecting is done in Tany, so it is made again.
    const calendarId = await createBookingsCalendar(access, link.name)
    await saveGoogleLink(dealerId, { ...link, calendarId })
    await matchBookings(access, calendarId, events, from)
  }
}

/**
 * Called after a booking or a blocked time changed. It runs once the answer is on its way, so nobody waits for Google, and it never
 * throws: the next change, or "Check now", puts right whatever did not arrive.
 */
export function syncBookingsSoon(dealerId: string): void {
  if (!googleCalendarConfig()) return
  const run = () => syncBookings(dealerId).catch((error) => console.error(`google calendar not updated: ${safeErrorMessage(error)}`))
  try {
    after(run)
  } catch {
    void run() // outside a request, such as a scheduled job
  }
}

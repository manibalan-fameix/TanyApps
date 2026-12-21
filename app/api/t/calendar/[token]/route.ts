import { and, desc, eq, gt, inArray } from "drizzle-orm"

import { tenantFrom } from "@/lib/core/guards"
import { rateLimit } from "@/lib/core/rate-limit"
import { TOKEN_RE } from "@/lib/core/tracking/fix"
import { appointments, orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { adminUrl } from "@/lib/env"
import { calendarFile } from "@/lib/experts/calendar"
import { blockedEvent, ownerEvent } from "@/lib/experts/events"
import { isFeedToken } from "@/lib/experts/store"

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } })

/**
 * A professional's bookings as a calendar, for the private link they add to Google, Apple or Outlook. The link itself is the key:
 * it carries customers' names and addresses, so it can be replaced at any time from Booking settings. The address has no file
 * extension on purpose: the proxy, which names the tenant, does not run for paths that look like files.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ctx = await tenantFrom(request.headers, "experts")
  if (!ctx || !TOKEN_RE.test(token)) return notFound()
  if (!(await rateLimit(`calendar-feed:${ctx.dealer.id}:${ctx.ip}`, 60, 10 * 60_000))) return new Response("Too many requests", { status: 429 })
  if (!(await isFeedToken(ctx.dealer.id, token))) return notFound()

  const db = scopedDb(ctx.dealer.id)
  const held = await db.appointments.select(and(eq(appointments.isActive, true), gt(appointments.endsAt, new Date(Date.now() - 30 * 86_400_000))), { orderBy: [desc(appointments.startsAt)], limit: 1000 })
  const ids = held.flatMap((a) => (a.orderId ? [a.orderId] : []))
  const booked = new Map((ids.length ? await db.orders.select(inArray(orders.id, ids)) : []).map((o) => [o.id, o]))
  const events = held.flatMap((a) => {
    if (!a.orderId) return [blockedEvent(a)]
    const order = booked.get(a.orderId)
    // Not a booking until it is paid for.
    return order && order.status !== "pending_payment" ? [ownerEvent(a, order, adminUrl(`/orders/${order.id}`))] : []
  })
  return new Response(calendarFile(`${ctx.dealer.displayName} bookings`, events), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
  })
}

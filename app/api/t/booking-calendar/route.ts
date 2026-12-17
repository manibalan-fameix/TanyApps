import { eq } from "drizzle-orm"

import { tenantFrom } from "@/lib/core/guards"
import { rateLimit } from "@/lib/core/rate-limit"
import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { tenantUrl } from "@/lib/env"
import { calendarFile } from "@/lib/experts/calendar"
import { customerEvent } from "@/lib/experts/events"
import { appointmentOf } from "@/lib/experts/store"

/** One booking as a calendar file, for its customer. The booking code is the key, as it is for the booking page. */
export async function GET(request: Request) {
  const none = () => new Response("Not found", { status: 404 })
  const ctx = await tenantFrom(request.headers, "experts")
  const code = new URL(request.url).searchParams.get("code") ?? ""
  if (!ctx || !/^[A-Za-z0-9]{6}$/.test(code)) return none()
  if (!(await rateLimit(`booking-calendar:${ctx.ip}`, 30, 10 * 60_000))) return new Response("Too many requests", { status: 429 })
  const [order] = await scopedDb(ctx.dealer.id).orders.select(eq(orders.code, code.toUpperCase()), { limit: 1 })
  const visit = order && order.status !== "pending_payment" ? await appointmentOf(ctx.dealer.id, order.id) : null
  if (!order || !visit) return none()
  const event = customerEvent(visit, order, { name: ctx.dealer.displayName, phone: ctx.dealer.phone }, tenantUrl(ctx.dealer.slug, `/o/${order.code}`))
  return new Response(calendarFile(ctx.dealer.displayName, [event]), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="booking-${order.code}.ics"`, "Cache-Control": "private, no-store" },
  })
}

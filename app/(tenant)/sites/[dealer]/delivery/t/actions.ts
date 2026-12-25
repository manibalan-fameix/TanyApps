"use server"

import { tenantContext } from "@/lib/core/guards"
import { eq } from "drizzle-orm"

import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { dropFix } from "@/lib/restaurant/live-location"
import { moveOrder } from "@/lib/restaurant/order-moves"
import { hashRiderToken } from "@/lib/restaurant/tracking"
import { orderByRiderToken } from "@/lib/restaurant/trip"
import { rateLimit } from "@/lib/core/rate-limit"
import { ORDER_INDUSTRIES } from "@/lib/verticals"

type Result = { ok: true; status: string } | { ok: false; error: string }

/**
 * The rider's two taps, through their private delivery link: "I have picked it up" and "Delivered". The link proves
 * which order this is, so there is no sign-in. A rider can only move their own order forward, one step at a time.
 */
export async function tripAct(token: string, kind: "pickup" | "delivered", collectedCash: boolean): Promise<Result> {
  const tenant = await tenantContext(ORDER_INDUSTRIES)
  if (!tenant) return { ok: false, error: "This link is not available." }
  const { dealer } = tenant
  if (!(await rateLimit(`trip-act:${(await hashRiderToken(token)).slice(0, 16)}`, 20, 10 * 60_000))) return { ok: false, error: "Too many taps. Wait a moment." }

  const order = await orderByRiderToken(dealer.id, token)
  if (!order) return { ok: false, error: "This delivery link is no longer active." }
  const db = scopedDb(dealer.id)
  // When the move loses a race, a second tap that finds the order already there is a success.
  const isAt = async (status: string) => (await db.orders.select(eq(orders.id, order.id), { limit: 1 }))[0]?.status === status
  const changed: Result = { ok: false, error: "This order was just changed. Refresh and try again." }

  if (kind === "pickup") {
    if (order.status === "out_for_delivery") return { ok: true, status: order.status }
    if (order.status === "new") return { ok: false, error: "The restaurant has not confirmed this order yet." }
    if (!["confirmed", "preparing", "ready"].includes(order.status)) return { ok: false, error: "This order cannot be picked up now." }
    if (!(await moveOrder(dealer.id, order, { status: "out_for_delivery", pickedUpAt: new Date(), updatedAt: new Date() })) && !(await isAt("out_for_delivery"))) return changed
    return { ok: true, status: "out_for_delivery" }
  }

  if (order.status === "completed") return { ok: true, status: "completed" }
  if (order.status !== "out_for_delivery") return { ok: false, error: "Mark the order as picked up first." }
  const takeCash = collectedCash && order.paymentMethod === "cod" && order.paymentStatus !== "paid"
  if (!(await moveOrder(dealer.id, order, { status: "completed", deliveredAt: new Date(), updatedAt: new Date(), ...(takeCash ? { paymentStatus: "paid", paidAt: new Date() } : {}) })) && !(await isAt("completed"))) return changed
  // The trip is over: stop showing where the rider is.
  await dropFix(dealer.id, order.id)
  return { ok: true, status: "completed" }
}

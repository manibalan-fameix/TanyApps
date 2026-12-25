import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { z } from "zod"

import { safeErrorMessage } from "@/lib/core/safe-error"
import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { moveOrder } from "@/lib/restaurant/order-moves"
import { nextStatuses, type OrderStatus } from "@/lib/restaurant/orders"
import type { Fulfilment } from "@/lib/restaurant/settings"
import { stageOf } from "@/lib/shipping/shiprocket-api"
import { secretsMatch } from "@/lib/core/secure-compare"
import { shipmentByAwb, storedWebhookToken, updateShipment } from "@/lib/shipping/store"

/**
 * Tracking updates from a shop's own Shiprocket account (Settings → Additional Settings → Webhooks there). The address names the
 * shop and the token in the header proves it is that shop's account; Shiprocket refuses addresses containing "shiprocket" or "sr",
 * hence "courier". Only parcels Tany booked for that shop are updated, and the order follows: picked up moves it out for delivery,
 * delivered completes it.
 */
const updateSchema = z.object({
  awb: z.union([z.string(), z.number()]).transform(String),
  current_status: z.string().optional(),
  shipment_status: z.string().optional(),
  scans: z.array(z.record(z.string(), z.unknown())).optional(),
})

/**
 * Walks the order forward one step at a time until it reaches `target`, so a courier that reports "delivered" while the shop
 * never marked the order packed still completes it. Each step queues the shopper's WhatsApp update as usual; an update that is
 * already out of date by the time it is sent is dropped by the queue.
 */
async function advance(dealerId: string, orderId: string, target: OrderStatus): Promise<void> {
  const line = ["confirmed", "preparing", "ready", "out_for_delivery", "completed"] as OrderStatus[]
  for (let i = 0; i < line.length; i++) {
    const [order] = await scopedDb(dealerId).orders.select(eq(orders.id, orderId), { limit: 1 })
    if (!order || order.status === target || !line.includes(order.status as OrderStatus) || line.indexOf(order.status as OrderStatus) > line.indexOf(target)) return
    const next = nextStatuses(order.status as OrderStatus, order.fulfilment as Fulfilment).find((n) => n !== "cancelled")
    if (!next || !line.includes(next)) return
    const now = new Date()
    const moved = await moveOrder(dealerId, order, {
      status: next,
      updatedAt: now,
      ...(next === "out_for_delivery" ? { pickedUpAt: order.pickedUpAt ?? now } : {}),
      ...(next === "completed" ? { deliveredAt: now, ...(order.paymentMethod === "cod" && order.paymentStatus !== "paid" ? { paymentStatus: "paid", paidAt: now } : {}) } : {}),
    })
    if (!moved) return
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ dealerId: string }> }) {
  const { dealerId } = await params
  if (!z.uuid().safeParse(dealerId).success) return NextResponse.json({ error: "not_found" }, { status: 404 })
  const sent = (req.headers.get("x-api-key") ?? req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim()
  const stored = await storedWebhookToken(dealerId)
  if (!(await secretsMatch(stored, sent))) return NextResponse.json({ error: "unauthorized" }, { status: 401 })

  const body: unknown = await req.json().catch(() => null)
  const update = updateSchema.safeParse(body)
  // Shiprocket's "Test Webhook" and updates for parcels booked outside Tany are answered 200, so it keeps the address.
  if (!update.success) return NextResponse.json({ ok: true, ignored: true })
  try {
    const shipment = await shipmentByAwb(dealerId, update.data.awb)
    if (!shipment) return NextResponse.json({ ok: true, ignored: true })
    const status = (update.data.current_status ?? update.data.shipment_status ?? shipment.status).slice(0, 60)
    const stage = stageOf(status)
    const events = (update.data.scans ?? []).slice(-30).map((e) => ({ at: String(e.date ?? ""), status: String(e["sr-status-label"] ?? e.activity ?? "").slice(0, 120), location: e.location ? String(e.location).slice(0, 80) : undefined }))
    await updateShipment(dealerId, shipment.id, { status, stage, ...(events.length ? { events: events.reverse() } : {}) })

    const target: OrderStatus | null = stage === "in_transit" ? "out_for_delivery" : stage === "delivered" ? "completed" : null
    if (target) await advance(dealerId, shipment.orderId, target)
  } catch (error) {
    // A non-2xx makes Shiprocket send it again.
    console.error(`courier webhook failed: ${safeErrorMessage(error)}`)
    return NextResponse.json({ error: "failed" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

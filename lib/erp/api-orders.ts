import { and, asc, eq, gt, gte, inArray } from "drizzle-orm"

import { scopedDb } from "../db/scoped"
import { erpItemLinks, erpOrderExports, menuItems, orders } from "../db/schema"
import { gstIncluded } from "../restaurant/orders"
import type { OrderLine } from "../db/schema/restaurant"
import type { ConnectionRow } from "./store"

/** A line's unit rate before GST: its price, less its share of the order's GST when the price includes it. */
export function priceBeforeGst(l: OrderLine): number {
  if (!l.gstIncluded) return l.price
  return Math.round(((l.price * l.qty - (l.gst ?? 0)) / l.qty) * 1e6) / 1e6
}

const LISTED = ["confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"]

/**
 * Orders for an ERP reading them through the Tany API: accepted (or cancelled) online orders since the shop turned the API
 * on, oldest first, each line with the shop's item code. These are the shop's own customers, read with the shop's own key.
 */
export async function ordersForApi(row: ConnectionRow, opts: { since?: Date; pendingOnly: boolean; limit: number }) {
  const db = scopedDb(row.dealerId)
  const from = opts.since && opts.since > row.connectedAt ? opts.since : row.connectedAt
  const list = await db.orders.select(and(opts.since ? gt(orders.updatedAt, from) : gte(orders.createdAt, from), inArray(orders.status, LISTED)), { orderBy: [asc(orders.updatedAt)], limit: Math.min(opts.limit, 200) })
  if (!list.length) return []
  const acks = new Map((await db.erpOrderExports.select(and(eq(erpOrderExports.connectionId, row.id), inArray(erpOrderExports.orderId, list.map((o) => o.id))))).map((e) => [e.orderId, e]))
  const itemIds = [...new Set(list.flatMap((o) => o.lines.map((l) => l.itemId)))]
  const links = new Map((await db.erpItemLinks.select(and(eq(erpItemLinks.connectionId, row.id), inArray(erpItemLinks.itemId, itemIds)))).map((l) => [l.itemId!, l.externalCode]))
  const products = new Map((await db.menuItems.select(inArray(menuItems.id, itemIds))).map((m) => [m.id, m.details ?? {}]))
  return list
    .map((o) => ({ o, action: nextAction(o.status, acks.get(o.id)?.status) }))
    .filter(({ action }) => !opts.pendingOnly || action !== null)
    .map(({ o, action }) => ({
      code: o.code,
      status: o.status,
      /** book: put it in the ERP. cancel: it was booked, then cancelled in Tany. null: nothing to do. */
      action,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      customer: { name: o.customerName, phone: o.customerPhone, address: o.address, pincode: o.pincode },
      fulfilment: o.fulfilment,
      /**
       * True when the line prices the guest saw include GST (a shop). Each line's `price` is then its rate before GST, so
       * items plus `gst` make the bill, as for a restaurant; `priceInclGst` is what the guest paid per unit.
       */
      pricesIncludeGst: gstIncluded(o),
      lines: o.lines.map((l) => {
        const d = products.get(l.itemId)
        const rate = typeof l.gstRate === "number" ? l.gstRate : typeof d?.gst === "number" ? d.gst : null
        return { itemCode: links.get(l.itemId) ?? d?.sku ?? d?.barcode ?? null, name: l.name, variant: l.portion, qty: l.qty, price: priceBeforeGst(l), priceInclGst: l.gstIncluded ? l.price : null, hsn: d?.hsn ?? null, gstRate: rate }
      }),
      subtotal: o.subtotal,
      discount: o.discount,
      deliveryFee: o.deliveryFee,
      gst: o.gst,
      tip: o.tip,
      total: o.total,
      payment: { method: o.paymentMethod, status: o.paymentStatus },
      erp: acks.get(o.id)?.status === "sent" ? { acknowledged: true, number: acks.get(o.id)?.externalNumber ?? null } : { acknowledged: false, number: null },
    }))
}

/**
 * What the ERP still has to do with an order: book an accepted one it does not have, or cancel one it booked that was
 * cancelled in Tany. A cancelled order it never booked needs nothing. A failed one is offered again.
 */
export function nextAction(orderStatus: string, exportStatus: string | undefined): "book" | "cancel" | null {
  if (orderStatus === "cancelled") return exportStatus === "sent" ? "cancel" : null
  return exportStatus === "sent" || exportStatus === "cancel_sent" || exportStatus === "skipped" ? null : "book"
}

export type AckResult = { result: "booked"; erpNumber: string | null } | { result: "cancelled" } | { result: "failed"; error: string }

/**
 * The ERP reports what happened to an order: booked (with its own bill number; its stock now includes the sale), cancelled
 * there too, or failed with a reason the owner sees under Orders. A failure keeps the units held, and the order is offered again.
 */
export async function acknowledgeOrder(row: ConnectionRow, code: string, ack: AckResult): Promise<boolean> {
  const db = scopedDb(row.dealerId)
  const [order] = await db.orders.select(and(eq(orders.code, code), gte(orders.createdAt, row.connectedAt)), { limit: 1 })
  if (!order) return false
  const now = new Date()
  const [existing] = await db.erpOrderExports.select(and(eq(erpOrderExports.connectionId, row.id), eq(erpOrderExports.orderId, order.id)), { limit: 1 })
  const attempts = (existing?.attempts ?? 0) + 1
  const set =
    ack.result === "booked"
      ? { status: "sent", externalNumber: ack.erpNumber, externalId: ack.erpNumber, lastError: null, sentAt: now, updatedAt: now, attempts }
      : ack.result === "cancelled"
        ? { status: "cancel_sent", lastError: null, updatedAt: now, attempts }
        : { status: existing?.status === "sent" ? "sent" : "failed", lastError: ack.error.slice(0, 300), updatedAt: now, attempts }
  await db.erpOrderExports.insert({ connectionId: row.id, orderId: order.id, ...set }).onConflictDoUpdate({ target: [erpOrderExports.connectionId, erpOrderExports.orderId], set })
  return true
}

/**
 * What a new-order or new-lead alert says. Pure. It can show on a locked phone that anyone may pick up, so the customer's name, number, address and
 * note are never in it.
 */
import { dateLabel, timeLabel } from "../experts/slots"
import type { LeadSource } from "../leads/labels"
import { FULFILMENT_LABEL, type Fulfilment } from "../restaurant/settings"

export type OrderForPush = { id: string; code: string; status: string; fulfilment: string; total: number; paymentStatus: string; lines: { qty: number }[]; startsAt: Date | null }
/** What public/sw.js shows. */
export type PushPayload = { title: string; body: string; url: string; tag: string; /** Sounds even while the app is on screen, for news the app does not announce itself. */ loud?: boolean }

/** Opens an order of one shop, switching to that shop first when the person runs several (app/(admin)/open-order). */
export const orderLink = (dealerId: string, orderId: string) => `/open-order?shop=${dealerId}&order=${orderId}`

export function newOrderPush(shop: { id: string; name: string }, o: OrderForPush): PushPayload {
  const booking = o.fulfilment === "visit"
  const online = o.fulfilment === "online"
  const items = o.lines.reduce((n, l) => n + l.qty, 0)
  const when = booking && o.startsAt ? `${dateLabel(o.startsAt)}, ${timeLabel(o.startsAt)}` : null
  return {
    title: `New ${booking ? "booking" : online ? "request" : "order"} · ₹${o.total.toLocaleString("en-IN")}`,
    body: [
      shop.name.replace(/\s+/g, " ").trim().slice(0, 60),
      when ?? `${items} ${items === 1 ? "item" : "items"}`,
      booking || online ? null : (FULFILMENT_LABEL[o.fulfilment as Fulfilment] ?? null),
      o.paymentStatus === "paid" ? "Paid" : null,
      // The stock check did not pass it, or this kind of work always waits for a person.
      o.status === "new" ? "Waiting for you to confirm" : null,
    ].filter(Boolean).join(" · "),
    url: orderLink(shop.id, o.id),
    tag: `order-${o.id}`,
  }
}

export type LeadForPush = { id: string; source: LeadSource; car: string; preferredAt: Date | null }
const LEAD_TITLE: Record<LeadSource, string> = { test_drive: "New test drive request", enquiry: "New enquiry", hold: "Car booked" }

/** Opens a lead of one showroom, switching to it first when the person runs several. */
export const leadLink = (dealerId: string, leadId: string) => `/open-order?shop=${dealerId}&lead=${leadId}`

export function newLeadPush(shop: { id: string; name: string }, l: LeadForPush): PushPayload {
  return {
    title: LEAD_TITLE[l.source],
    body: [l.car, l.preferredAt ? `${dateLabel(l.preferredAt)}, ${timeLabel(l.preferredAt)}` : null, shop.name.replace(/\s+/g, " ").trim().slice(0, 60)].filter(Boolean).join(" · "),
    url: leadLink(shop.id, l.id),
    tag: `lead-${l.id}`,
    loud: true,
  }
}

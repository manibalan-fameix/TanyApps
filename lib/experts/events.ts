import type { orders } from "../db/schema"
import type { CalendarEvent } from "./calendar"
import type { Appointment } from "./store"

type Order = typeof orders.$inferSelect

const services = (o: Order) => o.lines.map((l) => `${l.qty > 1 ? `${l.qty} x ` : ""}${l.name}${l.portion ? ` (${l.portion})` : ""}`).join(", ")
/** The address with its pincode, which the customer has often typed into the address already. */
export const place = (o: Pick<Order, "address" | "pincode">) => (o.pincode && !o.address?.includes(o.pincode) ? [o.address, o.pincode].filter(Boolean).join(", ") : (o.address ?? ""))
const spot = (o: Order) => (o.latitude !== null && o.longitude !== null ? { lat: o.latitude, lng: o.longitude } : null)
const money = (o: Order) => `Rs ${o.total.toLocaleString("en-IN")}, ${o.paymentStatus === "paid" ? "paid" : o.paymentStatus === "refunded" ? "refunded" : "to be paid after the service"}`

const times = (a: Appointment, changedAt: Date) => ({ id: a.id, start: a.startsAt, end: a.endsAt, sequence: a.sequence, changedAt: a.updatedAt > changedAt ? a.updatedAt : changedAt })

/** A booking as the professional sees it in their own calendar: who, where, what to collect, and a link to it. */
export function ownerEvent(a: Appointment, o: Order, bookingUrl: string): CalendarEvent {
  const at = spot(o)
  return {
    ...times(a, o.updatedAt),
    title: `${services(o)} · ${o.customerName}`,
    description: [`Booking ${o.code}`, `Phone: ${o.customerPhone}`, money(o), o.note && `Note: ${o.note}`, at && `Directions: https://www.google.com/maps/dir/?api=1&destination=${at.lat},${at.lng}`, bookingUrl].filter(Boolean).join("\n"),
    location: place(o),
    geo: at,
    url: bookingUrl,
    confirmed: o.status !== "new",
  }
}

/** Time the owner blocked, in their own calendar. */
export const blockedEvent = (a: Appointment): CalendarEvent => ({ ...times(a, a.updatedAt), title: a.note ? `Blocked: ${a.note}` : "Blocked" })

/** A booking as the customer adds it to theirs. */
export function customerEvent(a: Appointment, o: Order, business: { name: string; phone: string | null }, bookingUrl: string): CalendarEvent {
  return {
    ...times(a, o.updatedAt),
    title: `${services(o)} with ${business.name}`,
    description: [`Booking ${o.code}`, business.phone && `Phone: ${business.phone}`, money(o), bookingUrl].filter(Boolean).join("\n"),
    location: place(o),
    geo: spot(o),
    url: bookingUrl,
    confirmed: o.status !== "new",
    cancelled: !a.isActive,
  }
}

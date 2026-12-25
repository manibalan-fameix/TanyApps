import { z } from "zod"

import { type StatusGraph, defineStatusGraph } from "../core/status-graph"
import type { OrderLine } from "../db/schema/restaurant.ts"
import { type ZoneRow, findZone, PINCODE_RE } from "./delivery"
import { validCoords } from "./location"
import { type Fulfilment, FULFILMENTS, type OrderSettings, PAYMENT_METHODS, atCustomerPlace, enabledFulfilments, isBooking } from "./settings"
import { unitsByItem } from "./stock"

export const ORDER_STATUSES = ["pending_payment", "new", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  new: "New",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready",
  out_for_delivery: "Out for delivery",
  completed: "Completed",
  cancelled: "Cancelled",
}

/** How a business works an order: a restaurant cooks it (false), a shop packs it (true), a professional takes bookings ("visit", also for work done online). */
export type WorkKind = boolean | "visit"
export const workKind = (industry: string | null | undefined): WorkKind => (industry === "experts" ? "visit" : industry === "retail")

const VISIT_LABEL: Partial<Record<OrderStatus, string>> = { out_for_delivery: "On the way", preparing: "In progress" }

/** A status's name. A shop packs an order where a restaurant prepares it; a professional travels to the customer and does the work. */
export const statusLabel = (s: OrderStatus, work: WorkKind = false): string =>
  work === "visit" ? (VISIT_LABEL[s] ?? STATUS_LABEL[s]) : work && s === "preparing" ? "Packing" : STATUS_LABEL[s]

/** What the guest reads on their tracking page. */
export const STATUS_MESSAGE: Record<OrderStatus, string> = {
  pending_payment: "Complete your payment to place this order. Unpaid orders are released after 20 minutes.",
  new: "We have received your order and will confirm it shortly.",
  confirmed: "Your order is confirmed.",
  preparing: "We are preparing your food.",
  ready: "Your order is ready.",
  out_for_delivery: "Your order is on the way.",
  completed: "Order completed. Thank you!",
  cancelled: "This order was cancelled.",
}

/** What a customer reads on their booking page (TanyExpert). */
export const VISIT_MESSAGE: Record<OrderStatus, string> = {
  pending_payment: "Complete your payment to book this time. Unpaid bookings are released after 20 minutes.",
  new: "We have received your booking and will confirm it shortly.",
  confirmed: "Your booking is confirmed.",
  preparing: "Your service is in progress.",
  ready: "Your booking is confirmed.",
  out_for_delivery: "We are on the way to you.",
  completed: "Service completed. Thank you!",
  cancelled: "This booking was cancelled.",
}

/** The same for a booking done online (an influencer), where nobody travels and there is no time slot. */
export const ONLINE_MESSAGE: Record<OrderStatus, string> = {
  ...VISIT_MESSAGE,
  pending_payment: "Complete your payment to send this booking. Unpaid bookings are released after 20 minutes.",
  new: "We have received your booking. We will read your brief and reply shortly.",
  preparing: "We are working on it.",
  out_for_delivery: "We are working on it.",
  completed: "Work completed. Thank you!",
}

/**
 * The steps shown in order, per fulfilment. A visit has the journey first and the work after it. Pickup and dine-in skip "out for delivery". A delivery order is "ready" once it is
 * cooked or packed and waiting for whoever takes it out (a delivery partner or the shop's own staff).
 */
export function timelineFor(fulfilment: Fulfilment): OrderStatus[] {
  if (fulfilment === "visit") return ["new", "confirmed", "out_for_delivery", "preparing", "completed"]
  if (fulfilment === "online") return ["new", "confirmed", "preparing", "completed"]
  return fulfilment === "delivery"
    ? ["new", "confirmed", "preparing", "ready", "out_for_delivery", "completed"]
    : ["new", "confirmed", "preparing", "ready", "completed"]
}

/** The guest's tracking message for a ready delivery order, which is waiting to go out rather than to be collected. */
export const DELIVERY_READY_MESSAGE = "Your order is ready and will be on its way soon."

/**
 * The order lifecycle for one kind of fulfilment: each step moves to the next one on its timeline, any unfinished order
 * can be cancelled, and an unpaid online order (`pending_payment`) can only be dropped until payment arrives.
 */
export function orderGraph(fulfilment: Fulfilment): StatusGraph<OrderStatus> {
  const line = timelineFor(fulfilment)
  // Any unfinished order can be cancelled, including a status that is not a step on this fulfilment's timeline.
  const transitions = Object.fromEntries(ORDER_STATUSES.map((s) => [s, ["cancelled"] as OrderStatus[]])) as Record<OrderStatus, OrderStatus[]>
  transitions.completed = []
  transitions.cancelled = []
  line.forEach((status, i) => {
    if (status !== "completed") transitions[status] = [line[i + 1], "cancelled"]
  })
  return defineStatusGraph(transitions)
}

/** Statuses an order may move to next. Cancelling is allowed until it is done. */
export function nextStatuses(status: OrderStatus, fulfilment: Fulfilment): OrderStatus[] {
  return [...orderGraph(fulfilment).next(status)]
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
/** Six unambiguous characters (no 0/O/1/I), about a billion combinations. */
export function newOrderCode(random: (n: number) => number = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join("")
}

// ---------- checkout input ----------

const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+91|91|0)?[6-9][0-9]{9}$/, "Enter a valid 10-digit mobile number."))
  .transform((v) => `+91${v.slice(-10)}`)

/** GST on a taxable amount, rounded to whole rupees. The checkout screen uses the same function so it never disagrees with the server. */
export const gstOn = (taxable: number, percent: number): number => Math.max(0, Math.round((taxable * percent) / 100))

/** One line's part in the GST: what the guest pays for it before any coupon, and its GST rate in percent. */
export type GstLine = { amount: number; rate: number }

/**
 * GST on an order's items, in whole rupees, and each line's share of it (the shares add up to the total). A restaurant adds
 * GST on top of its prices at one rate. A shop's prices already include GST, as Indian shelf prices and MRP do, each at the
 * product's own rate; the bill then shows how much of what the guest pays is GST. A coupon comes off every line in proportion
 * first. The total is rounded to the nearest rupee, as the CGST Act allows. The checkout screens use this too.
 */
export function orderGst(lines: GstLine[], discount: number, included: boolean): { gst: number; shares: number[] } {
  const gross = lines.reduce((n, l) => n + l.amount, 0)
  const exact = lines.map((l) => {
    const net = gross > 0 ? l.amount - (Math.min(discount, gross) * l.amount) / gross : 0
    return Math.max(0, included ? (net * l.rate) / (100 + l.rate) : (net * l.rate) / 100)
  })
  // Rounded to a millionth first, so splitting into lines never tips an exact half the other way.
  const gst = Math.max(0, Math.round(Math.round(exact.reduce((n, v) => n + v, 0) * 1e6) / 1e6))
  const shares = exact.map((v) => Math.floor(v))
  let left = gst - shares.reduce((n, v) => n + v, 0)
  for (const { i } of exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break
    shares[i]++
    left--
  }
  return { gst, shares }
}

/** The GST rate for one line: a shop uses the product's own rate (from its ERP or the Products sheet) when it has one; otherwise, and always for a restaurant, the shop's rate. */
export const lineGstRate = (productRate: number | null | undefined, shopRate: number, included: boolean): number =>
  included && typeof productRate === "number" && productRate >= 0 ? productRate : shopRate

/** Whether an order's prices include its GST (a shop's order placed since prices became GST-inclusive). */
export const gstIncluded = (order: { lines: OrderLine[] }): boolean => order.lines.some((l) => l.gstIncluded)

/** What the guest pays for the items after the coupon, GST included. */
export const itemsPaid = (order: { lines: OrderLine[]; subtotal: number; discount: number; gst: number }): number =>
  Math.max(0, order.subtotal - order.discount + (gstIncluded(order) ? 0 : order.gst))

/** The most a guest can tip on one order, in whole rupees. */
export const MAX_TIP = 500

export const checkoutSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(60),
  phone,
  fulfilment: z.enum(FULFILMENTS),
  paymentMethod: z.enum(PAYMENT_METHODS).default("cod"),
  address: z.string().trim().max(300).default(""),
  pincode: z.string().trim().max(6).default(""),
  /** Live location from the guest's phone, for delivery. Optional; ignored unless it is a real point in India. */
  latitude: z.number().nullable().default(null),
  longitude: z.number().nullable().default(null),
  /** Long enough for a brand's brief to an influencer; the other checkouts stop at 300 on screen. */
  note: z.string().trim().max(1000).default(""),
  couponCode: z.string().trim().toUpperCase().max(30).default(""),
  /** The start the customer picked for a visit, in epoch milliseconds. Checked against the calendar on the server. */
  startsAt: z.number().int().positive().nullable().default(null),
  /** The customer explicitly agreed to WhatsApp order updates. */
  whatsappOptIn: z.boolean().default(false),
  /** The shared campaign link the guest arrived from. Only used to credit the campaign: a bad value is dropped, never an error. */
  campaign: z.object({ code: z.string().max(12), source: z.string().max(30) }).optional().catch(undefined),
  /** Whole rupees for the delivery partner. Only counted on delivery orders. */
  tip: z.number().int().min(0).max(MAX_TIP).default(0),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        portion: z.string().max(30).nullable().default(null),
        qty: z.number().int().min(1).max(20),
        /** A rented piece: the day the customer picks it up (YYYY-MM-DD, India). Null for anything bought. */
        rentFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
      }),
    )
    .min(1, "Your cart is empty.")
    .max(40),
})
export type CheckoutInput = z.infer<typeof checkoutSchema>

// ---------- pricing (always computed on the server from stored prices) ----------

export type PricedItem = {
  id: string
  name: string
  price: number
  portions: { label: string; price: number }[]
  isAvailable: boolean
  /** Units left, or null when stock is not tracked. */
  stock?: number | null
  /** The product's own GST rate in percent, when it has one. */
  gstRate?: number | null
}

export type CouponRow = {
  code: string
  kind: string
  value: number
  minOrder: number
  maxDiscount: number | null
  isActive: boolean
  expiresAt: Date | null
}

export type PriceResult =
  | { ok: true; lines: OrderLine[]; subtotal: number; discount: number; deliveryFee: number; gst: number; tip: number; total: number; pincode: string | null; zoneName: string | null; etaMinutes: number | null }
  | { ok: false; error: string; field?: string }

/** Discount a coupon gives on a subtotal, or an error for the guest. */
export function couponDiscount(coupon: CouponRow | null, subtotal: number, now = new Date()): { discount: number } | { error: string } {
  if (!coupon || !coupon.isActive) return { error: "That coupon code is not valid." }
  if (coupon.expiresAt && coupon.expiresAt.getTime() < now.getTime()) return { error: "That coupon has expired." }
  if (subtotal < coupon.minOrder) return { error: `Add ₹${coupon.minOrder - subtotal} more to use this coupon.` }
  const raw = coupon.kind === "percent" ? Math.floor((subtotal * coupon.value) / 100) : coupon.value
  const capped = coupon.kind === "percent" && coupon.maxDiscount != null ? Math.min(raw, coupon.maxDiscount) : raw
  return { discount: Math.max(0, Math.min(capped, subtotal)) }
}

export function priceOrder(
  input: Pick<CheckoutInput, "fulfilment" | "address"> & { lines: { itemId: string; portion: string | null; qty: number }[]; pincode?: string; tip?: number },
  items: PricedItem[],
  settings: OrderSettings,
  coupon: CouponRow | null,
  couponRequested: boolean,
  now = new Date(),
  zones: ZoneRow[] = [],
  zonesRequired = true,
  /** A shop's prices include GST at each product's rate; a restaurant's do not. */
  pricesIncludeGst = false,
): PriceResult {
  if (!settings.acceptingOrders) return { ok: false, error: isBooking(input.fulfilment) ? "We are not taking bookings right now." : "We are not taking orders right now." }
  const visit = isBooking(input.fulfilment)
  const toCustomer = atCustomerPlace(input.fulfilment)
  if (!enabledFulfilments(settings).includes(input.fulfilment)) return { ok: false, error: "That option is not available. Choose another.", field: "fulfilment" }
  if (toCustomer && input.address.length < 6) return { ok: false, error: visit ? "Enter the address for the visit." : "Enter your delivery address.", field: "address" }

  // With delivery zones set up, a delivery address must be inside one; the zone then sets the fee and minimum.
  // When the restaurant limits delivery by distance instead (`zonesRequired` false), a matching zone still sets the
  // charge, but an address outside every zone is allowed: the distance check decides who can order.
  let zone: ZoneRow | null = null
  const pincode = (input.pincode ?? "").trim()
  if (toCustomer && zones.some((z) => z.isActive)) {
    if (zonesRequired) {
      if (!PINCODE_RE.test(pincode)) return { ok: false, error: "Enter your 6-digit pincode.", field: "pincode" }
      zone = findZone(zones, pincode)
      if (!zone) return { ok: false, error: visit ? "Sorry, we do not visit that pincode yet. Please call us." : "Sorry, we do not deliver to that pincode yet. Try pickup or call us.", field: "pincode" }
    } else if (PINCODE_RE.test(pincode)) {
      zone = findZone(zones, pincode)
    }
  }

  const byId = new Map(items.map((i) => [i.id, i]))
  for (const [id, units] of unitsByItem(input.lines)) {
    const item = byId.get(id)
    if (item && item.stock != null && units > item.stock)
      return { ok: false, error: item.stock <= 0 ? `${item.name} is sold out right now.` : `Only ${item.stock} left of ${item.name}.` }
  }
  const lines: OrderLine[] = []
  for (const l of input.lines) {
    const item = byId.get(l.itemId)
    if (!item) return { ok: false, error: visit ? "A service you chose is no longer offered." : "A dish in your cart is no longer on the menu." }
    if (!item.isAvailable) return { ok: false, error: visit ? `${item.name} is not available right now.` : `${item.name} is sold out right now.` }
    let price = item.price
    if (item.portions.length > 0) {
      const portion = item.portions.find((p) => p.label === l.portion)
      if (!portion) return { ok: false, error: `Choose ${visit ? "an option" : "a portion"} for ${item.name}.` }
      price = portion.price
    }
    lines.push({ itemId: item.id, name: item.name, portion: l.portion, price, qty: l.qty })
  }

  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0)
  const minOrder = zone?.minOrder ?? settings.minOrder
  if (subtotal < minOrder) return { ok: false, error: `The minimum ${visit ? "booking" : "order"}${zone ? ` for ${zone.name}` : ""} is ₹${minOrder}.` }

  let discount = 0
  if (couponRequested) {
    const c = couponDiscount(coupon, subtotal, now)
    if ("error" in c) return { ok: false, error: c.error, field: "couponCode" }
    discount = c.discount
  }
  const free = settings.freeDeliveryAbove !== null && subtotal - discount >= settings.freeDeliveryAbove
  const deliveryFee = toCustomer && !free ? (zone ? zone.fee : settings.deliveryFee) : 0
  // GST is charged on the items after the coupon, in whole rupees. Delivery and the tip carry none.
  const rates = lines.map((l) => lineGstRate(byId.get(l.itemId)?.gstRate, settings.gstPercent, pricesIncludeGst))
  const { gst, shares } = orderGst(lines.map((l, i) => ({ amount: l.price * l.qty, rate: rates[i] })), discount, pricesIncludeGst)
  if (pricesIncludeGst) lines.forEach((l, i) => Object.assign(l, { gstIncluded: true as const, gstRate: rates[i], gst: shares[i] }))
  // A tip is for the delivery partner, so it only exists on delivery orders.
  const tip = input.fulfilment === "delivery" ? Math.max(0, Math.min(MAX_TIP, Math.floor(input.tip ?? 0))) : 0
  return {
    ok: true,
    lines,
    subtotal,
    discount,
    deliveryFee,
    gst,
    tip,
    total: subtotal - discount + deliveryFee + (pricesIncludeGst ? 0 : gst) + tip,
    pincode: toCustomer && pincode ? pincode : null,
    zoneName: zone?.name ?? null,
    etaMinutes: zone?.etaMinutes ?? null,
  }
}

/** How long an unpaid online order holds its stock before it is released. */
export const PAYMENT_WINDOW_MINUTES = 20

/** The coordinates to keep on an order: only when the order goes to the customer, and only when they are a real point in India. */
export function coordsToStore(fulfilment: string, lat: number | null, lng: number | null): { latitude: number | null; longitude: number | null } {
  if (!atCustomerPlace(fulfilment) || lat === null || lng === null || !validCoords(lat, lng)) return { latitude: null, longitude: null }
  return { latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lng * 1e6) / 1e6 }
}

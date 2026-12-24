"use server"

import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm"
import { z } from "zod"

import { billingState } from "@/lib/billing/state"
import { coupons, deliveryZones, menuItems, orders, rentals, reviews } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { rateLimit } from "@/lib/core/rate-limit"
import { checkoutKeyFor, verifyPaymentFor } from "@/lib/route/brand-razorpay"
import { createFoodOrder } from "@/lib/route/razorpay"
import { rememberConsent as rememberWhatsAppConsent } from "@/lib/whatsapp/queue"
import { runStockBot } from "@/lib/restaurant/auto-confirm"
import { applyOrderPayment, expireUnpaidOrders, onlinePaymentsAvailable, payoutAccountFor } from "@/lib/restaurant/payments"
import { checkoutSchema, coordsToStore, couponDiscount, priceOrder } from "@/lib/restaurant/orders"
import { indiaToday, planRental, readRental, rentalPieces, takenPickupDays } from "@/lib/restaurant/rental"
import { advanceDue, paidOnline, readAdvance } from "@/lib/experts/advance"
import { atCustomerPlace, dealerOrderSettings, paymentOptions } from "@/lib/restaurant/settings"
import { findZone } from "@/lib/restaurant/delivery"
import { pinAgreement } from "@/lib/core/geo/pin-check"
import { type Place, pincodeCentre, reverseGeocode, searchPlaces } from "@/lib/restaurant/geocode"
import { validCoords } from "@/lib/restaurant/location"
import { checkRadius, formatKm, readServiceArea } from "@/lib/restaurant/service-area"
import { cancelAndRestock, placeOrderAtomically } from "@/lib/restaurant/stock-server"
import { MAX_REVIEW_VIDEO_BYTES, REVIEW_VIDEO_TYPES, checkReviewMedia, reviewMediaKey, reviewVideoExt } from "@/lib/restaurant/review-media"
import { getStorage } from "@/lib/storage"
import { tenantContext } from "@/lib/core/guards"
import { currentCustomer } from "@/lib/core/login/customer"
import { creditCampaign } from "@/lib/share/credit"
import { isUniqueViolation } from "@/lib/cabs/pg"
import type { DealerProfile } from "@/lib/tenant/dealer"
import { getBrandRazorpay, getBrandRazorpayKeyId } from "@/lib/tenant/payment-gateway"
import { razorpayCredentials } from "@/lib/billing/razorpay"
import { MAX_SERVICE_MINUTES, visitMinutes } from "@/lib/experts/settings"
import type { DaySlots } from "@/lib/experts/slots"
import { TIME_TAKEN, type Visit, checkVisit, freeDays } from "@/lib/experts/store"
import { ORDER_INDUSTRIES, pricesIncludeGst, takesVisits, worksOnline } from "@/lib/verticals"
import { type CourierQuote, canShip, courierQuote } from "@/lib/shipping/courier-quote"

type Fail = { ok: false; error: string; field?: string }

const context = () => tenantContext(ORDER_INDUSTRIES)

const unavailable: Fail = { ok: false, error: "This business is not taking requests right now." }

/** Re-checks a coupon against the guest's current subtotal so the checkout can show the saving. */
export async function previewCoupon(code: string, subtotal: number): Promise<{ ok: true; discount: number } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`coupon:${ctx.dealer.id}:${ctx.ip}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  const clean = code.trim().toUpperCase()
  if (!clean || !Number.isFinite(subtotal) || subtotal < 0) return { ok: false, error: "Enter a coupon code." }
  const [row] = await scopedDb(ctx.dealer.id).coupons.select(eq(coupons.code, clean), { limit: 1 })
  const result = couponDiscount(row ?? null, Math.floor(subtotal))
  return "error" in result ? { ok: false, error: result.error } : { ok: true, discount: result.discount }
}

export type DeliveryQuote = {
  zoneName: string
  fee: number
  minOrder: number | null
  etaMinutes: number | null
  /** Beyond the shop's own area: sent by Shiprocket courier, at its live price, arriving by `days`. */
  courier?: { days: string }
}

/** What delivering to a pincode would cost, so the checkout can show it before the order is placed. */
export async function previewDelivery(
  pincode: string,
  lat: number | null = null,
  lng: number | null = null,
  /** The cart, for a courier price: how many pieces, its value, and whether it is cash on delivery. */
  cart: { items?: number; value?: number; cod?: boolean } = {},
): Promise<{ ok: true; quote: DeliveryQuote | null } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`quote:${ctx.dealer.id}:${ctx.ip}`, 60, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  const check = await areaCheck(ctx.dealer, pincode.trim(), lat !== null && lng !== null && validCoords(lat, lng) ? { lat, lng } : null)
  if (!check.deliverable) return { ok: false, error: notDeliverable(check, takesVisits(ctx.dealer.industry)), field: "pincode" }
  if (check.courier) {
    const items = Math.min(200, Math.max(1, Math.floor(Number(cart.items) || 1)))
    const value = Math.min(10_000_000, Math.max(0, Number(cart.value) || 0))
    const q = await courierQuote(ctx.dealer.id, { toPincode: pincode.trim(), items, cod: cart.cod === true, value })
    if (!q) return { ok: false, error: NO_COURIER, field: "pincode" }
    return { ok: true, quote: { zoneName: "Courier", fee: q.fee, minOrder: null, etaMinutes: null, courier: { days: q.days } } }
  }
  if (!check.zonesEnabled || check.zone === null || check.fee === null) return { ok: true, quote: null }
  return { ok: true, quote: { zoneName: check.zone, fee: check.fee, minOrder: check.minOrder, etaMinutes: check.etaMinutes } }
}

const TOO_LONG = `These services take more than ${MAX_SERVICE_MINUTES / 60} hours together. Please book them on separate days.`

/** The shortest brief an influencer can decide on, in letters. */
const MIN_BRIEF = 10

const visitLinesSchema = z.array(z.object({ itemId: z.string().uuid(), qty: z.number().int().min(1).max(20) })).min(1).max(40)

/** The days and times a professional is free for the chosen services. Only start times leave the server, never what fills the rest. */
export async function getFreeTimes(lines: unknown): Promise<{ ok: true; minutes: number; days: DaySlots[] } | Fail> {
  const ctx = await context()
  if (!ctx || !takesVisits(ctx.dealer.industry) || worksOnline(ctx.dealer.industry, ctx.dealer.businessType)) return unavailable
  if (!(await rateLimit(`slots:${ctx.dealer.id}:${ctx.ip}`, 60, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  const parsed = visitLinesSchema.safeParse(lines)
  if (!parsed.success) return { ok: false, error: "Choose a service first." }
  // Unpaid bookings that ran out of time give their time back first.
  await expireUnpaidOrders(ctx.dealer.id)
  const items = await scopedDb(ctx.dealer.id).menuItems.select(and(eq(menuItems.published, true), inArray(menuItems.id, parsed.data.map((l) => l.itemId))))
  const minutes = visitMinutes(parsed.data, new Map(items.map((i) => [i.id, i.details?.durationMinutes])))
  if (minutes > MAX_SERVICE_MINUTES) return { ok: false, error: TOO_LONG }
  return { ok: true, minutes, days: await freeDays(ctx.dealer, minutes) }
}

/** The pickup days a rented piece cannot go out on in the coming months, because every piece is booked then. Only days leave the server. */
export async function getRentalDays(itemId: unknown): Promise<{ ok: true; taken: string[]; today: string } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`rent-days:${ctx.dealer.id}:${ctx.ip}`, 60, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  const id = z.string().uuid().safeParse(itemId)
  if (!id.success) return { ok: false, error: "This piece is not for rent." }
  await expireUnpaidOrders(ctx.dealer.id)
  const db = scopedDb(ctx.dealer.id)
  const [item] = await db.menuItems.select(and(eq(menuItems.id, id.data), eq(menuItems.published, true))!, { limit: 1 })
  const terms = readRental(item?.details?.rental)
  if (!item || !terms) return { ok: false, error: "This piece is not for rent." }
  const today = indiaToday()
  const booked = await db.rentals.select(and(eq(rentals.itemId, item.id), eq(rentals.isActive, true), gt(rentals.freeFrom, today))!)
  return { ok: true, today, taken: takenPickupDays(rentalPieces(item.stockQuantity), booked.map((b) => ({ from: b.startsOn, until: b.freeFrom, qty: b.qty })), terms) }
}

export type PaymentCheckout = { orderId: string; keyId: string; amount: number; name: string; description: string }

function checkoutFor(keyId: string | undefined | null, dealerName: string, code: string, orderId: string, amount: number): PaymentCheckout | null {
  return keyId ? { orderId, keyId, amount, name: dealerName, description: `Order ${code}` } : null
}

export async function placeOrder(input: unknown): Promise<{ ok: true; code: string; checkout: PaymentCheckout | null } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  const { dealer, ip } = ctx
  if (!billingState(dealer).hasAccess) return unavailable
  if (!(await rateLimit(`order:${dealer.id}:${ip}`, 8, 10 * 60_000))) return { ok: false, error: "Too many orders from this device. Please wait a few minutes." }

  const parsed = checkoutSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") }
  }
  const data = parsed.data
  // A professional only takes visits, and only a professional does. One who works online takes a brief instead of a time and a place.
  const worksOnlineOnly = worksOnline(dealer.industry, dealer.businessType)
  const visits = takesVisits(dealer.industry) && !worksOnlineOnly
  if (visits !== (data.fulfilment === "visit") || worksOnlineOnly !== (data.fulfilment === "online")) return { ok: false, error: "That option is not available. Choose another.", field: "fulfilment" }
  if (visits && data.startsAt === null) return { ok: false, error: "Pick a date and time.", field: "startsAt" }
  if (worksOnlineOnly && data.note.length < MIN_BRIEF) return { ok: false, error: "Tell us what you want to promote, in a line or two.", field: "note" }
  const db = scopedDb(dealer.id)
  const settings = dealerOrderSettings(dealer)
  if (!paymentOptions(settings, onlinePaymentsAvailable(dealer, await getBrandRazorpayKeyId(dealer.id))).includes(data.paymentMethod))
    return { ok: false, error: "That way of paying is not available. Choose another.", field: "paymentMethod" }

  // Unpaid online orders from earlier visitors give their stock back before this one looks for it.
  await expireUnpaidOrders(dealer.id)

  // The delivery destination is the address the guest typed. Their live location only counts when it is that same
  // place (it falls in the pincode they entered), otherwise someone far away could borrow a nearby phone location.
  const here = await trustedPoint(data)
  // The service radius is checked here too, so it cannot be skipped by calling this action directly.
  const where = atCustomerPlace(data.fulfilment) ? await areaCheck(dealer, data.pincode.trim(), here) : null
  if (where?.reason === "radius") return { ok: false, error: notDeliverable(where, visits), field: "pincode" }

  const ids = [...new Set(data.lines.map((l) => l.itemId))]
  const [items, couponRows, zoneRows] = await Promise.all([
    db.menuItems.select(and(eq(menuItems.published, true), inArray(menuItems.id, ids))),
    data.couponCode ? db.coupons.select(eq(coupons.code, data.couponCode), { limit: 1 }) : Promise.resolve([]),
    db.deliveryZones.select(eq(deliveryZones.isActive, true), { orderBy: [asc(deliveryZones.createdAt)] }),
  ])
  const priced = priceOrder(
    data,
    items.map((i) => ({ id: i.id, name: i.name, price: i.price, portions: i.portions, isAvailable: i.isAvailable, stock: i.stockQuantity, gstRate: i.details?.gst ?? null })),
    settings,
    couponRows[0] ?? null,
    Boolean(data.couponCode),
    new Date(),
    zoneRows.map((z) => ({ id: z.id, name: z.name, pincodes: z.pincodes, fee: z.fee, minOrder: z.minOrder, etaMinutes: z.etaMinutes, isActive: z.isActive })),
    // A courier parcel beyond the shop's own area needs no delivery zone.
    readServiceArea(dealer.serviceArea)?.radiusKm == null && !where?.courier,
    pricesIncludeGst(dealer.industry),
  )
  if (!priced.ok) return { ok: false, error: priced.error, field: priced.field }
  // Beyond the shop's own area the shopper pays Shiprocket's live courier price, priced again here so it cannot be changed
  // in the browser. The shop's free-delivery offer is for its own area, so it does not apply.
  let courier: CourierQuote | null = null
  if (where?.courier) {
    courier = await courierQuote(dealer.id, {
      toPincode: data.pincode.trim(),
      items: priced.lines.reduce((n, l) => n + l.qty, 0),
      cod: data.paymentMethod === "cod",
      value: priced.total - priced.deliveryFee,
    })
    if (!courier) return { ok: false, error: NO_COURIER, field: "pincode" }
  }
  const deliveryFee = courier ? courier.fee : priced.deliveryFee
  // A rental order holds days instead of taking stock, and adds the refundable deposit to what is paid.
  const rented = planRental(data.lines, items)
  if (!rented.ok) return { ok: false, error: rented.error, field: rented.field }
  const rental = rented.rental
  const total = priced.total - priced.deliveryFee + deliveryFee + (rental?.deposit ?? 0)
  let visit: Visit | undefined
  if (visits && data.startsAt !== null) {
    const minutes = visitMinutes(data.lines, new Map(items.map((i) => [i.id, i.details?.durationMinutes])))
    if (minutes > MAX_SERVICE_MINUTES) return { ok: false, error: TOO_LONG }
    const free = await checkVisit(dealer, data.startsAt, minutes)
    if (!free) return { ok: false, error: TIME_TAKEN, field: "startsAt" }
    visit = free
  }
  // A fully discounted order has nothing to charge, so it is settled at the counter like any other.
  const online = data.paymentMethod === "online" && total >= 1
  // A booking whose services ask for an advance pays only that online now; the rest is paid on the day.
  const byItem = new Map(items.map((i) => [i.id, i]))
  const advance = online && visits ? advanceDue(priced.lines.map((l) => ({ advance: readAdvance(byItem.get(l.itemId)?.details?.advance), price: l.price, qty: l.qty })), total) : 0
  const payNow = advance > 0 ? advance : total

  // Stock, order and stock log are written in ONE transaction (see placeOrderAtomically): a shortage, a failed insert or a crash
  // leaves the stock exactly as it was. Razorpay is called only after that has committed.
  let placed: Awaited<ReturnType<typeof placeOrderAtomically>>
  try {
    placed = await placeOrderAtomically(dealer.id, {
      // Rented pieces come back, so they never leave the stock count.
      lines: rental ? [] : priced.lines,
      visit,
      rentals: rental?.rows,
      couponCode: priced.discount > 0 ? data.couponCode : null,
      order: {
        customerName: data.name,
        customerPhone: data.phone,
        fulfilment: data.fulfilment,
        address: atCustomerPlace(data.fulfilment) ? data.address : null,
        note: data.note,
        lines: priced.lines,
        subtotal: priced.subtotal,
        discount: priced.discount,
        deliveryFee,
        gst: priced.gst,
        tip: priced.tip,
        total,
        advance,
        rental: rental ? { from: rental.from, to: rental.to, deposit: rental.deposit } : null,
        couponCode: priced.discount > 0 ? data.couponCode : null,
        pincode: priced.pincode,
        zoneName: courier ? "Courier" : priced.zoneName,
        ...coordsToStore(data.fulfilment, here?.lat ?? null, here?.lng ?? null),
        paymentMethod: online ? "online" : "cod",
        // An online order is not on the kitchen's list until the payment is confirmed.
        status: online ? "pending_payment" : "new",
      },
    })
  } catch {
    console.error("order insert failed")
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  if (!placed.ok) return { ok: false, error: placed.error, ...(placed.error === TIME_TAKEN ? { field: "startsAt" } : {}) }
  const code = placed.code
  if (data.whatsappOptIn) await rememberWhatsAppConsent(dealer.id, data.phone)
  await creditCampaign(dealer.id, code, data.campaign)
  if (!online) {
    await runStockBot(dealer.id, code)
    return { ok: true, code, checkout: null }
  }

  try {
    const brand = await getBrandRazorpay(dealer.id)
    const rz = await createFoodOrder({ brand, amount: payNow, receipt: code, linkedAccountId: payoutAccountFor(dealer), notes: { dealer_id: dealer.id, order_code: code } })
    const checkout = rz ? checkoutFor((brand ?? razorpayCredentials())?.keyId, dealer.displayName, code, rz.orderId, payNow) : null
    if (!rz || !checkout) throw new Error("payments unavailable")
    await db.orders.update({ razorpayOrderId: rz.orderId }, eq(orders.code, code))
    return { ok: true, code, checkout }
  } catch (error) {
    console.error(`razorpay order failed: ${error instanceof Error ? error.message : "unknown"}`)
    // Only while it is still waiting for payment, and the stock goes back with the cancel, once.
    await cancelAndRestock(dealer.id, { code }, ["pending_payment"], "payment could not start")
    return { ok: false, error: `We could not start the payment. Please try again, or choose to pay ${worksOnlineOnly ? "directly later" : visits ? "after the service" : "on delivery"}.` }
  }
}

/** Called after Razorpay Checkout succeeds. The signature proves this order was really paid. */
export async function confirmOrderPayment(input: { orderId: string; paymentId: string; signature: string }): Promise<{ ok: true; code: string } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`confirm:${ctx.ip}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  try {
    if (!(await verifyPaymentFor(ctx.dealer.id, input))) return { ok: false, error: "We could not verify that payment." }
    const r = await applyOrderPayment(input.orderId, input.paymentId, new Date(), ctx.dealer.id)
    if (!r.found || !r.code) return { ok: false, error: "We could not find that order." }
    if (r.refunded) return { ok: false, error: "This order expired before your payment arrived, so your payment is being refunded." }
    return { ok: true, code: r.code }
  } catch (error) {
    console.error(`confirm order payment failed: ${error instanceof Error ? error.message : "unknown"}`)
    return { ok: false, error: "We are still confirming your payment. Check your order page in a minute." }
  }
}

/** Reopens payment for an order that is still waiting, so a closed popup or a failed attempt can be retried. */
export async function getPaymentCheckout(code: string): Promise<{ ok: true; checkout: PaymentCheckout } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`paynow:${ctx.ip}`, 20, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  if (!/^[A-Za-z0-9]{6}$/.test(code)) return { ok: false, error: "Order not found." }
  await expireUnpaidOrders(ctx.dealer.id)
  const [order] = await scopedDb(ctx.dealer.id).orders.select(eq(orders.code, code.toUpperCase()), { limit: 1 })
  if (!order || order.status !== "pending_payment" || !order.razorpayOrderId) return { ok: false, error: "This order is not waiting for payment." }
  let checkout: PaymentCheckout | null = null
  try {
    checkout = checkoutFor(await checkoutKeyFor(ctx.dealer.id, order.razorpayOrderId), ctx.dealer.displayName, order.code, order.razorpayOrderId, paidOnline(order))
  } catch (error) {
    console.error(`reopen payment failed: ${error instanceof Error ? error.name : "unknown"}`)
  }
  return checkout ? { ok: true, checkout } : unavailable
}

/** A guest drops their own unpaid order, which frees the stock it was holding. */
export async function cancelPendingOrder(code: string): Promise<{ ok: true } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`cancel-pending:${ctx.ip}`, 20, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  if (!/^[A-Za-z0-9]{6}$/.test(code)) return { ok: false, error: "Order not found." }
  // The cancel and the stock coming back are one step, and only one caller can win it (a guest double-tap, the expiry job).
  const cancelled = await cancelAndRestock(ctx.dealer.id, { code: code.toUpperCase() }, ["pending_payment"], "cancelled by guest")
  if (!cancelled) return { ok: false, error: "This order can no longer be cancelled here." }
  return { ok: true }
}

const enquiryContact = {
  name: z.string().trim().min(2, "Enter your name.").max(60),
  phone: z.string().trim().regex(/^[0-9+\s-]{10,15}$/, "Enter a valid phone number."),
}

const enquirySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("question"), ...enquiryContact, message: z.string().trim().min(5, "Write a short message.").max(600) }),
  z.object({
    kind: z.literal("product"),
    ...enquiryContact,
    item: z.string().trim().min(2, "Tell us what you need.").max(80),
    quantity: z.string().trim().max(40).default(""),
    message: z.string().trim().max(400).default(""),
  }),
])

export async function sendEnquiry(input: unknown): Promise<{ ok: true } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`enquiry:${ctx.dealer.id}:${ctx.ip}`, 5, 60 * 60_000))) return { ok: false, error: "Too many messages. Please try again later." }
  const parsed = enquirySchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue.message, field: String(issue.path[0]) }
  }
  const { kind, name, phone } = parsed.data
  // A product request is kept as readable lines in the message, so it is sealed with the rest of the customer's words.
  const message =
    parsed.data.kind === "product"
      ? [parsed.data.item, parsed.data.quantity && `Quantity: ${parsed.data.quantity}`, parsed.data.message].filter(Boolean).join("\n")
      : parsed.data.message
  await scopedDb(ctx.dealer.id).enquiries.insert({ kind, name, phone, message })
  return { ok: true }
}

const bookingSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(60),
  phone: z.string().trim().regex(/^[0-9+\s-]{10,15}$/, "Enter a valid phone number."),
  guests: z.number().int("Enter the number of guests.").min(1, "At least 1 guest.").max(20, "For more than 20 guests, please call us."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time."),
  note: z.string().trim().max(300).default(""),
})

/** A guest asks for a table. The restaurant confirms by phone, so this only records the request. */
export async function requestTableBooking(input: unknown): Promise<{ ok: true } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`table-booking:${ctx.dealer.id}:${ctx.ip}`, 5, 60 * 60_000))) return { ok: false, error: "Too many requests. Please try again later." }
  const parsed = bookingSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue.message, field: String(issue.path[0]) }
  }
  const { date, time, ...rest } = parsed.data
  // The restaurant's day, not the server's: India has no daylight saving, so a fixed +05:30 is exact.
  const when = new Date(`${date}T${time}:00+05:30`)
  const now = Date.now()
  if (Number.isNaN(when.getTime()) || when.getTime() < now) return { ok: false, error: "Pick a time in the future.", field: "time" }
  if (when.getTime() > now + 60 * 24 * 60 * 60_000) return { ok: false, error: "We take bookings up to 60 days ahead.", field: "date" }
  await scopedDb(ctx.dealer.id).tableBookings.insert({ ...rest, bookingDate: date, bookingTime: time })
  return { ok: true }
}

const reviewSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(""),
  media: z.unknown().optional(),
})

/** Only the holder of a completed order's code can review, once per order. Reviews wait for the owner's approval. */
export async function submitReview(input: unknown): Promise<{ ok: true } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`review:${ctx.dealer.id}:${ctx.ip}`, 10, 60 * 60_000))) return { ok: false, error: "Too many tries. Please try again later." }
  const parsed = reviewSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Choose a rating from 1 to 5." }
  const db = scopedDb(ctx.dealer.id)
  const [order] = await db.orders.select(eq(orders.code, parsed.data.code), { limit: 1 })
  if (!order || order.status !== "completed") return { ok: false, error: "You can review once your order is completed." }
  const existing = await db.reviews.count(eq(reviews.orderId, order.id))
  if (existing > 0) return { ok: false, error: "You have already reviewed this order." }
  // Photos and a video need a signed-in customer (their files live in their own folder); a guest with only the order code cannot attach any.
  let media: Awaited<ReturnType<typeof checkReviewMedia>> = { ok: true, media: [] }
  if (Array.isArray(parsed.data.media) && parsed.data.media.length > 0) {
    const customer = await currentCustomer(ctx.dealer.id)
    if (!customer) return { ok: false, error: "Please sign in to add photos or a video." }
    media = await checkReviewMedia(parsed.data.media, { storage: getStorage(), dealerId: ctx.dealer.id, customerId: customer.id })
  }
  if (!media.ok) return { ok: false, error: media.error }
  await db.reviews.insert({
    orderId: order.id,
    name: order.customerName.split(" ")[0],
    rating: parsed.data.rating,
    comment: parsed.data.comment,
    media: media.media,
  })
  return { ok: true }
}

const shopReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(""),
  media: z.unknown().optional(),
})

/** Where the browser PUTs a review video (up to the size limit). Only a signed-in customer, only a video type, under their own folder. */
export async function requestReviewVideoUpload(input: { contentType: string; size: number }): Promise<{ ok: true; url: string; method: string; headers: Record<string, string>; publicUrl: string } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  const customer = await currentCustomer(ctx.dealer.id)
  if (!customer) return { ok: false, error: "Please sign in to add a video." }
  const ext = (REVIEW_VIDEO_TYPES as readonly string[]).includes(input?.contentType) ? reviewVideoExt(input.contentType) : undefined
  if (!ext) return { ok: false, error: "Add an MP4, MOV or WebM video." }
  if (!Number.isFinite(input.size) || input.size <= 0 || input.size > MAX_REVIEW_VIDEO_BYTES) return { ok: false, error: `The video must be under ${Math.round(MAX_REVIEW_VIDEO_BYTES / 1024 / 1024)} MB.` }
  if (!(await rateLimit(`review-video:${ctx.dealer.id}:${customer.id}`, 6, 60 * 60_000))) return { ok: false, error: "Too many uploads. Try again later." }
  const storage = getStorage()
  const key = reviewMediaKey(ctx.dealer.id, customer.id, crypto.randomUUID(), ext)
  const target = await storage.presignPut(key, input.contentType)
  return { ok: true, url: target.url, method: target.method, headers: target.headers, publicUrl: storage.publicUrl(key) }
}

/**
 * A signed-in customer's review of the shop itself, from the Reviews tab. One per customer (a second try is refused), and like
 * every review it waits for the owner's approval before it shows. Signing in proves a real phone number, which is what keeps
 * this from being a free-for-all.
 */
export async function submitShopReview(input: unknown): Promise<{ ok: true } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  const customer = await currentCustomer(ctx.dealer.id)
  if (!customer) return { ok: false, error: "Please sign in to write a review." }
  if (!(await rateLimit(`shop-review:${ctx.dealer.id}:${customer.id}`, 5, 60 * 60_000))) return { ok: false, error: "Too many tries. Please try again later." }
  const parsed = shopReviewSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Choose a rating from 1 to 5." }
  const db = scopedDb(ctx.dealer.id)
  if ((await db.reviews.count(and(eq(reviews.customerId, customer.id), isNull(reviews.orderId)))) > 0) return { ok: false, error: "You have already reviewed this shop." }
  const media = await checkReviewMedia(parsed.data.media, { storage: getStorage(), dealerId: ctx.dealer.id, customerId: customer.id })
  if (!media.ok) return { ok: false, error: media.error }
  try {
    await db.reviews.insert({
      customerId: customer.id,
      name: customer.name?.trim().split(/\s+/)[0] || "Customer",
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      media: media.media,
    })
  } catch (e) {
    // Two taps at once: the database's one-per-customer rule caught the second.
    if (isUniqueViolation(e)) return { ok: false, error: "You have already reviewed this shop." }
    throw e
  }
  return { ok: true }
}


// ---------- reviews of one service ----------

const REVIEW_PAGE = 5
const serviceReviewsSchema = z.object({ itemId: z.string().uuid(), sort: z.enum(["newest", "detailed", "lowest"]), offset: z.number().int().min(0).max(5000) })

export type ServiceReview = { id: string; name: string; rating: number; comment: string; photos: string[]; date: string }
/** `stars` is how many customers gave 5, 4, 3, 2 and 1, in that order. */
export type ServiceReviews = { stars: number[]; reviews: ServiceReview[]; more: boolean }

/** What customers said about one service, read when its details are opened. Approved reviews only. */
export async function loadServiceReviews(input: { itemId: string; sort: "newest" | "detailed" | "lowest"; offset: number }): Promise<({ ok: true } & ServiceReviews) | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  const parsed = serviceReviewsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Those reviews could not be read." }
  if (!(await rateLimit(`service-reviews:${ctx.dealer.id}:${ctx.ip}`, 120, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  const { itemId, sort, offset } = parsed.data
  // One more than a page, to know whether there is another.
  const { stars, rows } = await scopedDb(ctx.dealer.id).itemReviews(itemId, { sort, offset, limit: REVIEW_PAGE + 1 })
  return {
    ok: true,
    stars: [5, 4, 3, 2, 1].map((n) => stars.find((s) => s.rating === n)?.count ?? 0),
    more: rows.length > REVIEW_PAGE,
    reviews: rows.slice(0, REVIEW_PAGE).map((r) => ({
      id: r.id,
      name: r.name,
      rating: r.rating,
      comment: r.comment,
      photos: r.media.filter((m) => m.type === "image").map((m) => m.url),
      date: r.createdAt.toISOString(),
    })),
  }
}

// ---------- the guest's location ----------

export type AreaCheck = {
  /** Delivery zones are set up, so only pincodes inside one are served. */
  zonesEnabled: boolean
  deliverable: boolean
  zone: string | null
  fee: number | null
  etaMinutes: number | null
  minOrder: number | null
  /** Set when the restaurant limits delivery to a distance. `distanceKm` is null if it could not be worked out. */
  radius: { km: number; distanceKm: number | null; within: boolean } | null
  /** Why delivery is not possible here, if it is not. */
  reason: "zone" | "radius" | null
  /** Outside the shop's own area, but it ships all over India: the parcel goes by Shiprocket courier. */
  courier: boolean
}

const NO_COURIER = "Sorry, no courier reaches this pincode right now. Try pickup or call us."

type Point = { lat: number; lng: number }

/**
 * Whether this restaurant delivers to a pincode (and a live point, when the guest shared one): inside a delivery
 * zone if zones are set up, and within the service radius if one is set. With only a pincode the distance is
 * estimated from the pincode's centre. If that cannot be found, the radius is not held against the guest.
 */
async function areaCheck(dealer: DealerProfile, pincode: string, point: Point | null): Promise<AreaCheck> {
  const zones = await scopedDb(dealer.id).deliveryZones.select(eq(deliveryZones.isActive, true), { orderBy: [asc(deliveryZones.createdAt)] })
  const zone = zones.length ? findZone(zones, pincode) : null
  const area = readServiceArea(dealer.serviceArea)
  // With a distance limit, the distance decides who can order and zones only set the charge. Without one, zones decide.
  const zoneOk = area?.radiusKm != null || zones.length === 0 || zone !== null

  let radius: AreaCheck["radius"] = null
  if (area && area.radiusKm !== null) {
    const where = point ?? (pincode ? await pincodeCentre(pincode) : null)
    const rc = checkRadius(area, where)
    radius = { km: area.radiusKm, distanceKm: rc?.distanceKm ?? null, within: rc ? rc.within : true }
  }
  const radiusOk = radius ? radius.within : true
  // Beyond the shop's own area, a shop that ships all over India sends it by courier instead of turning the order away.
  const courier = !(zoneOk && radiusOk) && area?.reach === "india" && !takesVisits(dealer.industry) && /^[1-9]\d{5}$/.test(pincode) && (await canShip(dealer.id))
  if (courier)
    return { zonesEnabled: zones.length > 0, deliverable: true, zone: null, fee: null, etaMinutes: null, minOrder: null, radius, reason: null, courier: true }
  return {
    courier: false,
    zonesEnabled: zones.length > 0,
    deliverable: zoneOk && radiusOk,
    zone: zone?.name ?? null,
    fee: zone?.fee ?? null,
    etaMinutes: zone?.etaMinutes ?? null,
    minOrder: zone?.minOrder ?? null,
    radius,
    reason: !radiusOk ? "radius" : !zoneOk ? "zone" : null,
  }
}

/**
 * The guest's map point (live location or a pin), but only when it agrees with the pincode they typed (or they typed
 * none). If it cannot be confirmed against the pincode, the point is ignored and the pincode alone decides.
 */
async function trustedPoint(data: { latitude: number | null; longitude: number | null; pincode: string; fulfilment: string }): Promise<Point | null> {
  if (!atCustomerPlace(data.fulfilment) || data.latitude === null || data.longitude === null || !validCoords(data.latitude, data.longitude)) return null
  const point = { lat: data.latitude, lng: data.longitude }
  if (!data.pincode) return point
  const found = await reverseGeocode(point.lat, point.lng)
  const centre = found?.pincode === data.pincode ? null : await pincodeCentre(data.pincode)
  return pinAgreement(found?.pincode || null, centre, point, data.pincode) === "match" ? point : null
}

/** The sentence a guest reads when delivery is not possible. */
function notDeliverable(c: AreaCheck, visits = false): string {
  if (visits)
    return c.reason === "radius" && c.radius
      ? `Sorry, that is ${c.radius.distanceKm !== null ? `${formatKm(c.radius.distanceKm)} km away` : "too far"} and we travel up to ${formatKm(c.radius.km)} km.`
      : "Sorry, we do not visit that pincode yet. Please call us."
  return c.reason === "radius" && c.radius
    ? `Sorry, that is ${c.radius.distanceKm !== null ? `${formatKm(c.radius.distanceKm)} km` : "too far"} from the restaurant and we deliver up to ${formatKm(c.radius.km)} km. Try pickup instead.`
    : "Sorry, we do not deliver to that pincode yet. Try pickup or call us."
}

export type LocateResult = ({ ok: true; pincode: string; area: string; city: string; address: string } & AreaCheck) | Fail

/** Turns a live location into an address and pincode, and says whether this restaurant delivers there. Nothing is stored. */
export async function locateGuest(lat: number, lng: number): Promise<LocateResult> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`locate:${ctx.ip}`, 40, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  if (!validCoords(lat, lng)) return { ok: false, error: takesVisits(ctx.dealer.industry) ? "We can only come to places in India." : "We can only deliver within India." }
  const found = await reverseGeocode(lat, lng)
  if (!found) return { ok: false, error: "We could not find an address for that spot. Enter your pincode instead.", field: "geocode" }
  // The live point is used for the distance; the pincode it falls in decides the delivery zone.
  const check = await areaCheck(ctx.dealer, found.pincode, { lat, lng })
  return { ok: true, pincode: found.pincode, area: found.area, city: found.city || ctx.dealer.city, address: found.address, ...check }
}

/** Finds places in India for the guest's address search on the location map. */
export async function searchGuestPlaces(query: string): Promise<{ ok: true; places: Place[] } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`place-search:${ctx.ip}`, 40, 10 * 60_000))) return { ok: false, error: "Too many searches. Please wait a moment." }
  return { ok: true, places: await searchPlaces(String(query).slice(0, 120)) }
}

/** The same answer for a pincode the guest typed instead. */
export async function checkPincode(pincode: string): Promise<LocateResult> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`pincode:${ctx.ip}`, 60, 10 * 60_000))) return { ok: false, error: "Too many tries. Please wait a moment." }
  const clean = pincode.trim()
  if (!/^[1-9]\d{5}$/.test(clean)) return { ok: false, error: "Enter a 6-digit pincode.", field: "pincode" }
  const check = await areaCheck(ctx.dealer, clean, null)
  return { ok: true, pincode: clean, area: check.zone ?? "", city: ctx.dealer.city, address: "", ...check }
}

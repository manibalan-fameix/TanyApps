"use server"

import { and, desc, eq, gte } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { razorpayCredentials } from "@/lib/billing/razorpay"
import { applyBookingPayment, bookingDealerId } from "@/lib/bookings/service"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { emptyMarketplaceDetails, marketplaceDetailsSchema } from "@/lib/cars/marketplace"
import { tenantContext } from "@/lib/core/guards"
import { encrypt, tryDecrypt } from "@/lib/crypto"
import { type LeadRequestFail, joinQuestions, readLeadRequest } from "@/lib/leads/request"
import { cars, leads } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { rateLimit } from "@/lib/core/rate-limit"
import { customerPaymentsEnabled } from "@/lib/core/payments/customer-payments"
import { pushNewLeadSoon } from "@/lib/push/new-lead"
import { verifyPaymentFor } from "@/lib/route/brand-razorpay"
import { createBookingOrder } from "@/lib/route/razorpay"
import { getDealerBySlug } from "@/lib/tenant/dealer"
import { getBrandRazorpay } from "@/lib/tenant/payment-gateway"

export type BookingCheckout = { orderId: string; keyId: string; amount: number }

const bookingInput = z.object({
  dealerSlug: z.string().trim().min(1),
  carSlug: z.string().trim().min(1),
  buyerName: z.string().trim().min(2, "Enter your name.").max(80),
  buyerPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^(\+91|91|0)?[6-9][0-9]{9}$/, "Enter a valid 10-digit mobile number."))
    .transform((v) => `+91${v.slice(-10)}`),
})

/** A buyer asks for a test drive, or for the dealer to contact them. The dealer comes from the address of the site, never from the form. */
export async function sendLead(input: unknown): Promise<{ ok: true } | LeadRequestFail> {
  const ctx = await tenantContext(["motors"])
  if (!ctx) return { ok: false, error: "This showroom is not taking requests right now." }
  const { dealer, ip } = ctx
  const read = readLeadRequest(input, dealer.businessHours)
  if (!read.ok) return read
  const { carSlug, name, phone, source, preferredAt, message } = read.lead
  const tooMany = { ok: false as const, error: "Too many requests. Please try again later." }
  if (!(await rateLimit(`lead:${dealer.id}:${ip}`, 10, 60 * 60_000))) return tooMany
  if (!(await rateLimit(`lead-phone:${dealer.id}:${phone}`, 5, 60 * 60_000))) return tooMany

  try {
    const db = scopedDb(dealer.id)
    const [car] = await db.cars.select(eq(cars.slug, carSlug), { limit: 1 })
    if (!car || car.status !== "live") return { ok: false, error: "This car is no longer available." }

    // Sending the same request again changes the one the dealer already has, instead of adding a second.
    const now = new Date()
    const recent = await db.leads.select(
      and(eq(leads.carId, car.id), eq(leads.source, source), eq(leads.status, "new"), gte(leads.createdAt, new Date(now.getTime() - 24 * 60 * 60_000))),
      { orderBy: [desc(leads.createdAt)], limit: 50 }
    )
    const same = recent.find((l) => tryDecrypt(l.phone, dealer.id) === phone)
    if (same) await db.leads.update({ name, preferredAt, message: joinQuestions(same.message, message) }, eq(leads.id, same.id))
    else {
      const [lead] = await db.leads.insert({ carId: car.id, name, phone: encrypt(phone, dealer.id), source, preferredAt, message, consentAt: now }).returning({ id: leads.id })
      pushNewLeadSoon(dealer.id, lead.id)
    }
    return { ok: true }
  } catch (error) {
    console.error(`save lead failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Could not send. Please try again." }
  }
}

/** Creates a Razorpay order for a car's booking amount, paid in the dealer's own account when connected, else transferred to them in full. */
export async function createBooking(input: unknown): Promise<{ ok: true; checkout: BookingCheckout } | { ok: false; error: string }> {
  const parsed = bookingInput.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details." }
  const { dealerSlug, carSlug, buyerName, buyerPhone } = parsed.data

  if (!(await rateLimit(`booking:${buyerPhone}`, 5, 10 * 60_000))) return { ok: false, error: "Too many attempts. Try again in a few minutes." }

  const dealer = await getDealerBySlug(dealerSlug)
  if (!dealer) return { ok: false, error: "Dealer not found." }
  let brand: Awaited<ReturnType<typeof getBrandRazorpay>>
  try {
    brand = await getBrandRazorpay(dealer.id)
  } catch (error) {
    // Never fall back to another account when the dealer's own cannot be read.
    console.error(`read payment gateway failed: ${error instanceof Error ? error.name : "unknown"}`)
    return { ok: false, error: "Could not start payment. Please try again." }
  }
  const linkedAccountId = customerPaymentsEnabled() && dealer.razorpayAccountStatus === "activated" ? dealer.razorpayAccountId : null
  if (!brand && !linkedAccountId) {
    return { ok: false, error: "Online booking is not set up for this dealer yet." }
  }

  const db = scopedDb(dealer.id)
  const [car] = await db.cars.select(eq(cars.slug, carSlug), { limit: 1 })
  if (!car || car.status !== "live") return { ok: false, error: "This car is no longer available." }

  const details = marketplaceDetailsSchema.safeParse(car.marketplaceDetails ?? emptyMarketplaceDetails())
  const bookingAmount = details.success ? details.data.pricing.bookingAmount : null
  if (!bookingAmount) return { ok: false, error: "This car has no booking amount set." }

  const creds = brand ?? razorpayCredentials()
  if (!creds) return { ok: false, error: "Payments are not set up yet." }

  try {
    const order = await createBookingOrder({
      amount: bookingAmount,
      linkedAccountId,
      brand,
      notes: { dealer_id: dealer.id, car_id: car.id },
    })
    if (!order) return { ok: false, error: "Payments are not set up yet." }
    await db.bookings.insert({
      carId: car.id,
      buyerName,
      buyerPhone: encrypt(buyerPhone, dealer.id),
      amount: bookingAmount,
      razorpayOrderId: order.orderId,
      status: "created",
    })
    return { ok: true, checkout: { orderId: order.orderId, keyId: creds.keyId, amount: bookingAmount } }
  } catch (error) {
    console.error(`create booking failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Could not start payment. Please try again." }
  }
}

/**
 * Called after Checkout succeeds. The signature proves this order was actually paid. `ok` is true once this payment has been applied,
 * including when the webhook got there first. `lost` means another buyer's payment took the car first; this payment is being
 * refunded (`refund` says how far that has got: never "processed" unless Razorpay says so).
 */
export async function confirmBooking(input: { orderId: string; paymentId: string; signature: string; carSlug: string }): Promise<{ ok: boolean; lost?: boolean; duplicate?: boolean; refund?: "owed" | "pending" | "processed" | "failed" }> {
  try {
    const dealerId = await bookingDealerId(input.orderId)
    if (!dealerId || !(await verifyPaymentFor(dealerId, input))) return { ok: false }
    const r = await applyBookingPayment(input.orderId, input.paymentId, dealerId)
    revalidatePath(`/${input.carSlug}`)
    if (r.status === "lost") return { ok: false, lost: true, refund: r.refund }
    if (r.status === "other_payment") return { ok: false, duplicate: true, refund: r.refund }
    return { ok: r.status === "applied" || r.status === "already_applied" }
  } catch (error) {
    console.error(`confirm booking failed: ${safeErrorMessage(error)}`)
    return { ok: false }
  }
}

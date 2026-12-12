import { NextResponse } from "next/server"
import { z } from "zod"

import { verifyWebhookSignature } from "@/lib/billing/razorpay"
import { applyBookingPayment } from "@/lib/bookings/service"
import { countMetric } from "@/lib/core/metrics"
import { clearException, recordException } from "@/lib/core/payment-exceptions"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { applyOrderPayment } from "@/lib/restaurant/payments"
import { brandHoldsPayment } from "@/lib/route/brand-razorpay"
import { getBrandRazorpay } from "@/lib/tenant/payment-gateway"

/**
 * Payment events from a brand's own Razorpay account, signed with that brand's webhook secret. The business in the address decides
 * the secret, and everything after is limited to that business's own orders. Only captured payments matter here; subscriptions and
 * payout accounts belong to Tany's own webhook.
 */
export async function POST(req: Request, { params }: { params: Promise<{ dealerId: string }> }) {
  const { dealerId } = await params
  if (!z.uuid().safeParse(dealerId).success) return NextResponse.json({ error: "not_found" }, { status: 404 })
  let paymentRef: string | null = null
  try {
    const brand = await getBrandRazorpay(dealerId)
    if (!brand?.webhookSecret) return NextResponse.json({ error: "not_found" }, { status: 404 })

    const raw = await req.text()
    const signature = req.headers.get("x-razorpay-signature") ?? ""
    if (!signature || !(await verifyWebhookSignature(raw, signature, brand.webhookSecret))) {
      return NextResponse.json({ error: "bad_signature" }, { status: 400 })
    }

    let event: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string | null } } } }
    try {
      event = JSON.parse(raw)
    } catch {
      return NextResponse.json({ error: "bad_body" }, { status: 400 })
    }
    const payment = event.payload?.payment?.entity
    if ((event.event !== "order.paid" && event.event !== "payment.captured") || !payment?.id || !payment.order_id) {
      return NextResponse.json({ ok: true, ignored: true })
    }
    paymentRef = payment.id
    // A brand may use the same account for other sales: a payment that is not for one of our orders is simply not ours.
    if (!(await brandHoldsPayment(brand, payment.order_id, payment.id))) return NextResponse.json({ ok: true, ignored: true })

    const order = await applyOrderPayment(payment.order_id, payment.id, new Date(), dealerId)
    const refundFailed = order.found ? order.refundFailed : (await applyBookingPayment(payment.order_id, payment.id, dealerId)).refundFailed
    if (refundFailed) throw new Error("refund of a late payment failed")
    await clearException("webhook_failed", payment.id)
  } catch (error) {
    // A non-2xx makes Razorpay retry.
    console.error(`brand webhook failed: ${safeErrorMessage(error)}`)
    countMetric("razorpay_webhook_failed", { event: "brand" })
    if (paymentRef) await recordException({ kind: "webhook_failed", ref: paymentRef, businessId: dealerId, detail: `Brand account payment event failed: ${safeErrorMessage(error, 160)}` })
    return NextResponse.json({ error: "failed" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

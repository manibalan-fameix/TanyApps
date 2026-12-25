import { NextResponse } from "next/server"
import { z } from "zod"

import { verifyWebhookSignature } from "@/lib/billing/razorpay"
import { countMetric } from "@/lib/core/metrics"
import { recordException } from "@/lib/core/payment-exceptions"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { applyBrandPayment, capturedPayment, type RazorpayPaymentEvent } from "@/lib/route/brand-webhook"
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

    let event: RazorpayPaymentEvent
    try {
      event = JSON.parse(raw)
    } catch {
      return NextResponse.json({ error: "bad_body" }, { status: 400 })
    }
    const payment = capturedPayment(event)
    if (!payment) return NextResponse.json({ ok: true, ignored: true })
    paymentRef = payment.id
    if (!(await applyBrandPayment(dealerId, brand, payment))) return NextResponse.json({ ok: true, ignored: true })
  } catch (error) {
    // A non-2xx makes Razorpay retry.
    console.error(`brand webhook failed: ${safeErrorMessage(error)}`)
    countMetric("razorpay_webhook_failed", { event: "brand" })
    if (paymentRef) await recordException({ kind: "webhook_failed", ref: paymentRef, businessId: dealerId, detail: `Brand account payment event failed: ${safeErrorMessage(error, 160)}` })
    return NextResponse.json({ error: "failed" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

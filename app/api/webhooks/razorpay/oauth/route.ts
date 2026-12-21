import { NextResponse } from "next/server"

import { verifyWebhookSignature } from "@/lib/billing/razorpay"
import { countMetric } from "@/lib/core/metrics"
import { recordException } from "@/lib/core/payment-exceptions"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { applyBrandPayment, capturedPayment, type RazorpayPaymentEvent } from "@/lib/route/brand-webhook"
import { dealerForRazorpayOrder, getBrandRazorpay, handleRazorpayRevoked } from "@/lib/tenant/payment-gateway"

/**
 * Events from every account connected with "Connect with Razorpay", set once on Tany's partner application and signed with that
 * webhook's secret. A payment is matched to a business by its order, then checked in that business's own account.
 */
export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_OAUTH_WEBHOOK_SECRET?.trim()
  if (!secret) return NextResponse.json({ error: "not_found" }, { status: 404 })
  const raw = await req.text()
  const signature = req.headers.get("x-razorpay-signature") ?? ""
  if (!signature || !(await verifyWebhookSignature(raw, signature, secret))) return NextResponse.json({ error: "bad_signature" }, { status: 400 })

  let event: RazorpayPaymentEvent
  try {
    event = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: "bad_body" }, { status: 400 })
  }

  let dealerId: string | null = null
  const payment = capturedPayment(event)
  try {
    if (event.event === "account.app.authorization_revoked" && event.account_id) {
      await handleRazorpayRevoked(event.account_id)
      return NextResponse.json({ ok: true })
    }
    if (!payment) return NextResponse.json({ ok: true, ignored: true })
    dealerId = await dealerForRazorpayOrder(payment.orderId)
    const brand = dealerId ? await getBrandRazorpay(dealerId) : null
    if (!dealerId || !brand || !(await applyBrandPayment(dealerId, brand, payment))) return NextResponse.json({ ok: true, ignored: true })
  } catch (error) {
    // A non-2xx makes Razorpay retry.
    console.error(`razorpay application webhook failed: ${safeErrorMessage(error)}`)
    countMetric("razorpay_webhook_failed", { event: "oauth" })
    if (payment && dealerId) await recordException({ kind: "webhook_failed", ref: payment.id, businessId: dealerId, detail: `Connected account payment event failed: ${safeErrorMessage(error, 160)}` })
    return NextResponse.json({ error: "failed" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

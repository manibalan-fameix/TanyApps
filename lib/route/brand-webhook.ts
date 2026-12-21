import { applyBookingPayment } from "../bookings/service"
import { clearException } from "../core/payment-exceptions"
import { applyOrderPayment } from "../restaurant/payments"
import type { Credentials } from "../core/payments/razorpay-api"
import { brandHoldsPayment } from "./brand-razorpay"

export type RazorpayPaymentEvent = { event?: string; account_id?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string | null } } } }

/** The captured payment an event announces, or null when it is about something else. */
export function capturedPayment(event: RazorpayPaymentEvent): { id: string; orderId: string } | null {
  const payment = event.payload?.payment?.entity
  if ((event.event !== "order.paid" && event.event !== "payment.captured") || !payment?.id || !payment.order_id) return null
  return { id: payment.id, orderId: payment.order_id }
}

/**
 * Applies a payment taken in a brand's own account to that business's own orders only. False when it is not one of ours: a brand
 * may use the same account for other sales. Throws when a late payment's refund failed, so Razorpay retries.
 */
export async function applyBrandPayment(dealerId: string, brand: Credentials, payment: { id: string; orderId: string }): Promise<boolean> {
  if (!(await brandHoldsPayment(brand, payment.orderId, payment.id))) return false
  const order = await applyOrderPayment(payment.orderId, payment.id, new Date(), dealerId)
  const refundFailed = order.found ? order.refundFailed : (await applyBookingPayment(payment.orderId, payment.id, dealerId)).refundFailed
  if (refundFailed) throw new Error("refund of a late payment failed")
  await clearException("webhook_failed", payment.id)
  return true
}

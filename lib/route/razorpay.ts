// Thin per-vertical wrappers over lib/core/payments. The generic Razorpay code lives there; this file keeps the names the
// Motors and Eats flows already use and tags each order with what it is for (notes.kind).
import { createRouteOrder, type Credentials } from "../core/payments/razorpay-api"

export { createLinkedAccount, getAccountStatus, getCapturedPaymentId, getRefundStatus, isFinalRefundFailure, RazorpayError, RefundError, refundPayment, requestRouteProduct, type LinkedAccountInput, type RefundResult } from "../core/payments/razorpay-api"

/** A buyer's booking payment for a car: the full amount goes straight to the dealer (no platform cut), in their own account or their linked one. */
export function createBookingOrder(input: { amount: number; linkedAccountId: string | null; notes: Record<string, string>; brand?: Credentials | null }) {
  return createRouteOrder({ kind: "motors_booking", ...input })
}

/** A food order's payment. Without a linked account no transfer is made, which callers allow only for Razorpay test keys. */
export function createFoodOrder(input: { amount: number; receipt: string; linkedAccountId: string | null; notes: Record<string, string>; brand?: Credentials | null }) {
  return createRouteOrder({ kind: "eats_order", ...input })
}

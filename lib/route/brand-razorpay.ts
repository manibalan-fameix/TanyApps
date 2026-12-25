// A brand's own Razorpay account (Settings > Payments). New payments are taken there when it is connected. Older payments may sit in
// Tany's account, so anything about an existing payment first finds the account that holds it: Razorpay ids exist in one account only.
import { razorpayCredentials } from "../billing/razorpay"
import { getPayment, getOrder, isMissing, verifyCheckoutSignature, type Credentials } from "../core/payments/razorpay-api"
import { getBrandRazorpay } from "../tenant/payment-gateway"
import { getCapturedPaymentId, getRefundStatus, refundPayment, type RefundResult } from "./razorpay"

/** Runs a read against Tany's account and then the brand's, until one of them knows the id. Any other failure throws: never guess with money. */
async function firstKnown<T>(brand: Credentials, read: (creds: Credentials) => Promise<T | null>): Promise<{ creds: Credentials; value: T } | null> {
  const platform = razorpayCredentials()
  for (const creds of platform ? [platform, brand] : [brand]) {
    try {
      const value = await read(creds)
      if (value !== null) return { creds, value }
    } catch (error) {
      if (!isMissing(error)) throw error
    }
  }
  return null
}

/** Refunds a payment from the account that took it. Only a payment in Tany's account can have a transfer to reverse. */
export async function refundPaymentFor(dealerId: string, paymentId: string, amount: number, reverseTransfer: boolean): Promise<RefundResult> {
  const brand = await getBrandRazorpay(dealerId)
  if (brand) {
    const held = await firstKnown(brand, (creds) => getPayment(paymentId, creds))
    if (held?.creds === brand) return refundPayment(paymentId, amount, false, { creds: brand })
  }
  return refundPayment(paymentId, amount, reverseTransfer)
}

export async function getRefundStatusFor(dealerId: string, refundId: string) {
  const brand = await getBrandRazorpay(dealerId)
  if (!brand) return getRefundStatus(refundId)
  const found = await firstKnown(brand, (creds) => getRefundStatus(refundId, creds))
  if (!found) throw new Error("No connected Razorpay account knows this refund")
  return found.value
}

export async function getCapturedPaymentIdFor(dealerId: string, razorpayOrderId: string): Promise<string | null> {
  const brand = await getBrandRazorpay(dealerId)
  if (!brand) return getCapturedPaymentId(razorpayOrderId)
  const found = await firstKnown(brand, (creds) => getCapturedPaymentId(razorpayOrderId, creds))
  return found?.value ?? null
}

/** The key id Checkout must open an existing order with. */
export async function checkoutKeyFor(dealerId: string, razorpayOrderId: string): Promise<string | null> {
  const brand = await getBrandRazorpay(dealerId)
  if (!brand) return razorpayCredentials()?.keyId ?? null
  return (await firstKnown(brand, (creds) => getOrder(razorpayOrderId, creds)))?.creds.keyId ?? null
}

/**
 * Whether the brand's own account holds this payment, for this order. A signature alone is not enough here: the brand knows its own
 * secrets, so it could sign any payment id. Asking Razorpay stops it naming a payment that is not its own.
 */
export async function brandHoldsPayment(brand: Credentials, razorpayOrderId: string, paymentId: string): Promise<boolean> {
  try {
    const payment = await getPayment(paymentId, brand)
    return payment.order_id === razorpayOrderId && (payment.status === "captured" || payment.status === "authorized")
  } catch (error) {
    if (isMissing(error)) return false
    throw error
  }
}

/** Checks what Checkout returned for this brand's order, whichever account it was paid in. */
export async function verifyPaymentFor(dealerId: string, input: { orderId: string; paymentId: string; signature: string }): Promise<boolean> {
  if (await verifyCheckoutSignature(input)) return true
  const brand = await getBrandRazorpay(dealerId)
  if (!brand || !(await verifyCheckoutSignature(input, brand))) return false
  return brandHoldsPayment(brand, input.orderId, input.paymentId)
}

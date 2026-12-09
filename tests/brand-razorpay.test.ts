import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const getBrandRazorpay = vi.fn()
const applyOrderPayment = vi.fn()
const applyBookingPayment = vi.fn()
vi.mock("@/lib/tenant/payment-gateway", () => ({ getBrandRazorpay: (...a: unknown[]) => getBrandRazorpay(...a) }))
vi.mock("@/lib/restaurant/payments", () => ({ applyOrderPayment: (...a: unknown[]) => applyOrderPayment(...a) }))
vi.mock("@/lib/bookings/service", () => ({ applyBookingPayment: (...a: unknown[]) => applyBookingPayment(...a) }))
vi.mock("@/lib/core/payment-exceptions", () => ({ clearException: vi.fn(), recordException: vi.fn() }))

import { POST } from "../app/api/webhooks/razorpay/[dealerId]/route"
import { checkoutKeyFor, getCapturedPaymentIdFor, getRefundStatusFor, refundPaymentFor, verifyPaymentFor } from "../lib/route/brand-razorpay"
import { createFoodOrder } from "../lib/route/razorpay"

const DEALER = "6f1c1b0e-6a3f-4a55-9d0b-0d4b6d0c1a11"
const brand = { keyId: "rzp_test_brand", keySecret: "brand-secret", webhookSecret: "brand-hook" }
const sign = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex")

/** Which account holds what. Anything else is answered as Razorpay does for an unknown id. */
const held: Record<string, Record<string, unknown>> = {
  rzp_test_tany: { "/v1/payments/pay_tany": { id: "pay_tany", order_id: "order_tany", status: "captured" }, "/v1/orders/order_tany": { id: "order_tany" } },
  rzp_test_brand: {
    "/v1/payments/pay_brand": { id: "pay_brand", order_id: "order_brand", status: "captured" },
    "/v1/orders/order_brand": { id: "order_brand" },
    "/v1/orders/order_brand/payments": { items: [{ id: "pay_brand", status: "captured" }] },
    "/v1/refunds/rfnd_brand": { id: "rfnd_brand", status: "processed" },
  },
}
let posts: { key: string; path: string; body: Record<string, unknown> }[] = []
let downFor: string | null = null

beforeEach(() => {
  posts = []
  downFor = null
  getBrandRazorpay.mockReset().mockResolvedValue(brand)
  applyOrderPayment.mockReset().mockResolvedValue({ found: true, applied: true })
  applyBookingPayment.mockReset().mockResolvedValue({ applied: false, status: "not_found" })
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_tany")
  vi.stubEnv("RAZORPAY_KEY_SECRET", "tany-secret")
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const key = atob((init.headers as Record<string, string>).authorization.slice(6)).split(":")[0]
    const path = new URL(url).pathname
    if (key === downFor) return new Response("{}", { status: 500 })
    if (init.method === "POST") {
      posts.push({ key, path, body: JSON.parse(String(init.body)) })
      return new Response(JSON.stringify({ id: path.endsWith("/refund") ? "rfnd_1" : "order_new" }), { status: 200 })
    }
    const hit = held[key]?.[path]
    return hit ? new Response(JSON.stringify(hit), { status: 200 }) : new Response(JSON.stringify({ error: { description: "The id provided does not exist" } }), { status: 400 })
  }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("a brand's own Razorpay account", () => {
  it("takes the order itself: no transfer, captured automatically", async () => {
    await createFoodOrder({ amount: 250, receipt: "A", linkedAccountId: "acc_1", notes: {}, brand })
    expect(posts[0].key).toBe("rzp_test_brand")
    expect(posts[0].body).toMatchObject({ amount: 25000, payment_capture: 1, notes: { kind: "eats_order" } })
    expect(posts[0].body).not.toHaveProperty("transfers")
  })

  it("refunds from the account that took the payment", async () => {
    await refundPaymentFor(DEALER, "pay_brand", 250, true)
    await refundPaymentFor(DEALER, "pay_tany", 250, true)
    expect(posts.map((p) => [p.key, p.body.reverse_all])).toEqual([["rzp_test_brand", undefined], ["rzp_test_tany", 1]])
  })

  it("sends no refund when an account cannot be asked", async () => {
    downFor = "rzp_test_tany"
    await expect(refundPaymentFor(DEALER, "pay_brand", 250, true)).rejects.toThrow()
    downFor = "rzp_test_brand"
    await expect(refundPaymentFor(DEALER, "pay_brand", 250, true)).rejects.toThrow()
    expect(posts).toEqual([])
  })

  it("finds payments, refunds and the checkout key in whichever account has them", async () => {
    expect(await getCapturedPaymentIdFor(DEALER, "order_brand")).toBe("pay_brand")
    expect(await getRefundStatusFor(DEALER, "rfnd_brand")).toBe("processed")
    expect(await checkoutKeyFor(DEALER, "order_brand")).toBe("rzp_test_brand")
    expect(await checkoutKeyFor(DEALER, "order_tany")).toBe("rzp_test_tany")
  })

  it("makes no extra calls for a business without its own account", async () => {
    getBrandRazorpay.mockResolvedValue(null)
    await refundPaymentFor(DEALER, "pay_tany", 250, true)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe("confirming a payment", () => {
  const input = (secret: string, orderId: string, paymentId: string) => ({ orderId, paymentId, signature: sign(secret, `${orderId}|${paymentId}`) })

  it("accepts either account's real signature", async () => {
    expect(await verifyPaymentFor(DEALER, input("brand-secret", "order_brand", "pay_brand"))).toBe(true)
    expect(await verifyPaymentFor(DEALER, input("tany-secret", "order_tany", "pay_tany"))).toBe(true)
  })
  it("refuses a payment the brand signed for but does not hold, or holds for another order", async () => {
    expect(await verifyPaymentFor(DEALER, input("brand-secret", "order_tany", "pay_tany"))).toBe(false)
    expect(await verifyPaymentFor(DEALER, input("brand-secret", "order_other", "pay_brand"))).toBe(false)
  })
  it("refuses any other secret, and a brand signature once the account is disconnected", async () => {
    expect(await verifyPaymentFor(DEALER, input("wrong", "order_brand", "pay_brand"))).toBe(false)
    getBrandRazorpay.mockResolvedValue(null)
    expect(await verifyPaymentFor(DEALER, input("brand-secret", "order_brand", "pay_brand"))).toBe(false)
  })
})

describe("a brand's webhook", () => {
  const send = (payment: object, secret = "brand-hook", dealerId = DEALER) => {
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: payment } } })
    return POST(new Request("https://app.test/hook", { method: "POST", body, headers: { "x-razorpay-signature": sign(secret, body) } }), { params: Promise.resolve({ dealerId }) })
  }
  const paid = { id: "pay_brand", order_id: "order_brand" }

  it("applies a payment to that business's order only", async () => {
    expect((await send(paid)).status).toBe(200)
    expect(applyOrderPayment).toHaveBeenCalledWith("order_brand", "pay_brand", expect.any(Date), DEALER)
    expect(applyBookingPayment).not.toHaveBeenCalled()
  })
  it("tries car bookings when no order matches, still limited to the business", async () => {
    applyOrderPayment.mockResolvedValue({ found: false, applied: false })
    expect((await send(paid)).status).toBe(200)
    expect(applyBookingPayment).toHaveBeenCalledWith("order_brand", "pay_brand", DEALER)
  })
  it("refuses a wrong secret, a bad address and a business with no account", async () => {
    expect((await send(paid, "wrong")).status).toBe(400)
    expect((await send(paid, "brand-hook", "nope")).status).toBe(404)
    getBrandRazorpay.mockResolvedValue(null)
    expect((await send(paid)).status).toBe(404)
    expect(applyOrderPayment).not.toHaveBeenCalled()
  })
  it("ignores a signed event for a payment the brand's account does not hold", async () => {
    expect((await send({ id: "pay_tany", order_id: "order_tany" })).status).toBe(200)
    expect(applyOrderPayment).not.toHaveBeenCalled()
  })
  it("answers with an error when a late payment could not be refunded, so Razorpay retries", async () => {
    applyOrderPayment.mockResolvedValue({ found: true, applied: false, refundFailed: true })
    expect((await send(paid)).status).toBe(500)
  })
})

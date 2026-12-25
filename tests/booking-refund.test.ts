import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { refundPayment } from "../lib/route/razorpay"

describe("a car booking refund", () => {
  const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = []

  beforeEach(() => {
    calls.length = 0
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_abc")
    vi.stubEnv("RAZORPAY_KEY_SECRET", "secret")
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> })
      return new Response(JSON.stringify({ id: "rfnd_1" }), { status: 200 })
    }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("refunds the full amount in paise and reverses the transfer to the dealer's linked account", async () => {
    await refundPayment("pay_123", 5000, true)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("https://api.razorpay.com/v1/payments/pay_123/refund")
    expect(calls[0].body).toMatchObject({ amount: 500000, speed: "normal", reverse_all: 1 })
  })

  it("returns Razorpay's refund id and status, so callers can tell pending from processed", async () => {
    await expect(refundPayment("pay_123", 5000, true)).resolves.toEqual({ refundId: "rfnd_1", status: "pending" })
  })

  it("sends a stable idempotency key, so a repeated refund is the same refund", async () => {
    await refundPayment("pay_123", 5000, true)
    await refundPayment("pay_123", 5000, true)
    expect(calls[0].headers["X-Refund-Idempotency"]).toBe("tany_rf_pay_123_500000")
    expect(calls[1].headers["X-Refund-Idempotency"]).toBe(calls[0].headers["X-Refund-Idempotency"])
    expect(calls[1].body).toEqual(calls[0].body)
  })

  it("throws when Razorpay refuses, so the booking is not marked refunded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { description: "insufficient balance in linked account" } }), { status: 400 })))
    await expect(refundPayment("pay_123", 5000, true)).rejects.toThrow("insufficient balance")
  })

  it("throws, instead of silently doing nothing, when payments are not set up", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "")
    vi.stubEnv("RAZORPAY_KEY_SECRET", "")
    await expect(refundPayment("pay_123", 5000, true)).rejects.toThrow("not set up")
    expect(calls).toHaveLength(0)
  })
})

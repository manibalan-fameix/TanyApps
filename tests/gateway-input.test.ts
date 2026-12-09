import { describe, expect, it } from "vitest"

import { parseGatewayInput } from "@/lib/core/payments/gateway-profiles"

const razorpay = { keyId: " rzp_test_1 ", keySecret: "secret", webhookSecret: "hook" }

describe("parseGatewayInput", () => {
  it("trims the fields and picks out the key, secret and webhook secret", () => {
    const result = parseGatewayInput({ provider: "razorpay", credentials: razorpay })
    expect(result).toMatchObject({ ok: true, gateway: { provider: "razorpay", primaryKey: "rzp_test_1", primarySecret: "secret", webhookSecret: "hook" } })
  })

  it("asks for the first missing field", () => {
    expect(parseGatewayInput({ provider: "razorpay", credentials: {} })).toEqual({ ok: false, error: "Enter your Key ID." })
    expect(parseGatewayInput({ provider: "payu", credentials: { merchantKey: "k", salt: " " } })).toEqual({ ok: false, error: "Enter your Salt." })
  })

  it("rejects a wrong key format and an unknown gateway", () => {
    expect(parseGatewayInput({ provider: "razorpay", credentials: { ...razorpay, keyId: "abc" } }).ok).toBe(false)
    expect(parseGatewayInput({ provider: "unknown", credentials: {} }).ok).toBe(false)
  })
})

import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"

import { e164FromWhatsApp } from "../lib/tenant/vendor-by-phone"
import { vendorDeskToken, verifyVendorDeskToken } from "../lib/vendor-desk/auth"
import { indiaDate } from "../lib/vendor-desk/account"

const secret = "k".repeat(40)
const body = JSON.stringify({ action: "account", phone: "919876543210" })
const now = Date.UTC(2026, 11, 21, 6)

describe("vendor desk: signed requests from the WhatsApp service", () => {
  it("accepts a fresh token for this exact body", () => {
    expect(verifyVendorDeskToken(secret, `Bearer ${vendorDeskToken(secret, body, now)}`, body, now)).toBe(true)
  })

  it("refuses another body, another secret, an old token, a far-future token and junk", () => {
    const token = `Bearer ${vendorDeskToken(secret, body, now)}`
    expect(verifyVendorDeskToken(secret, token, body.replace("9198", "9199"), now)).toBe(false)
    expect(verifyVendorDeskToken("x".repeat(40), token, body, now)).toBe(false)
    expect(verifyVendorDeskToken(secret, token, body, now + 61_000)).toBe(false)
    expect(verifyVendorDeskToken(secret, `Bearer ${vendorDeskToken(secret, body, now + 10 * 60_000)}`, body, now)).toBe(false)
    expect(verifyVendorDeskToken(secret, null, body, now)).toBe(false)
    expect(verifyVendorDeskToken(secret, "Bearer abc", body, now)).toBe(false)
    expect(verifyVendorDeskToken("short", token, body, now)).toBe(false)
    expect(verifyVendorDeskToken(undefined, token, body, now)).toBe(false)
  })

  it("refuses a token signed for another audience", () => {
    const payload = Buffer.from(JSON.stringify({ aud: "tany-messaging-v1", exp: Math.floor(now / 1000) + 60 })).toString("base64url")
    const forged = `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`
    expect(verifyVendorDeskToken(secret, `Bearer ${forged}`, body, now)).toBe(false)
  })
})

describe("vendor desk: numbers and dates", () => {
  it("turns a WhatsApp sender id into E.164", () => {
    expect(e164FromWhatsApp("919876543210")).toBe("+919876543210")
    expect(e164FromWhatsApp("+91 98765 43210")).toBe("+919876543210")
    expect(e164FromWhatsApp("0987")).toBeNull()
    expect(e164FromWhatsApp("abc")).toBeNull()
  })

  it("writes dates in India time", () => {
    expect(indiaDate(new Date("2026-12-21T19:00:00Z"))).toBe("2026-12-22")
    expect(indiaDate(new Date("2026-12-21T18:00:00Z"))).toBe("2026-12-21")
  })
})

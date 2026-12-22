import { describe, expect, it } from "vitest"

import { codeInText, messageFor, newCode, showCode, whatsappLink } from "@/lib/auth/whatsapp-verify"
import { PHONE_VERIFY_AUDIENCE, vendorDeskToken, verifyVendorDeskToken } from "@/lib/vendor-desk/auth"

describe("Verify with WhatsApp", () => {
  it("makes codes without look-alike letters", () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/)
    expect(showCode("K7QX2M9P")).toBe("K7QX-2M9P")
  })

  it("finds the code in the customer's message however it was typed", () => {
    const text = messageFor("Copper Potz", "K7QX2M9P")
    expect(text).toBe("Verify my number for Copper Potz: K7QX-2M9P")
    expect(codeInText(text)).toBe("K7QX2M9P")
    expect(codeInText("k7qx 2m9p")).toBe("K7QX2M9P")
    expect(codeInText("k7qx2m9p please")).toBe("K7QX2M9P")
    expect(codeInText("hi, is the shop open?")).toBeNull()
    expect(codeInText("order 12345678")).toBeNull()
  })

  it("opens WhatsApp with the message typed in", () => {
    expect(whatsappLink("+91 63814 17396", "Verify my number: K7QX-2M9P")).toBe("https://wa.me/916381417396?text=Verify%20my%20number%3A%20K7QX-2M9P")
  })

  it("the service's call for Tany's number is signed for that purpose only", () => {
    const secret = "x".repeat(40)
    const body = JSON.stringify({ from: "919876543210", text: "K7QX-2M9P" })
    const token = `Bearer ${vendorDeskToken(secret, body, Date.now(), PHONE_VERIFY_AUDIENCE)}`
    expect(verifyVendorDeskToken(secret, token, body, Date.now(), PHONE_VERIFY_AUDIENCE)).toBe(true)
    // A vendor-desk token is not accepted here, nor this one at the vendor desk.
    expect(verifyVendorDeskToken(secret, `Bearer ${vendorDeskToken(secret, body)}`, body, Date.now(), PHONE_VERIFY_AUDIENCE)).toBe(false)
    expect(verifyVendorDeskToken(secret, token, body)).toBe(false)
  })
})

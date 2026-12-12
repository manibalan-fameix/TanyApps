import { describe, expect, it } from "vitest"

import { checkPairOtp, maskPhone, pairOtp } from "@/lib/erp/pair-otp"

const OWNER = "+919876543899"
const token = "x".repeat(40)

describe("connecting a shop computer is confirmed by an OTP to the owner's own mobile", () => {
  it("shows only the last digits of the number", () => {
    expect(maskPhone(OWNER)).toBe("+91 ••••• ••899")
  })

  it("asks for an OTP only when the owner has a mobile number and phone sign-in is set up", () => {
    expect(pairOtp(OWNER, true)).toEqual({ required: true, phone: OWNER, masked: "+91 ••••• ••899" })
    expect(pairOtp(null, true)).toEqual({ required: false })
    expect(pairOtp(OWNER, false)).toEqual({ required: false })
    expect(pairOtp("98765", true)).toEqual({ required: false })
  })

  it("accepts a proof for the owner's own number only", async () => {
    const otp = pairOtp(OWNER, true)
    expect(await checkPairOtp(otp, token, async () => OWNER)).toBeNull()
    expect(await checkPairOtp(otp, token, async () => "+919999999999")).toMatch(/different mobile number/)
    expect(await checkPairOtp(otp, token, async () => null)).toMatch(/could not be checked/)
    expect(await checkPairOtp(otp, token, async () => { throw new Error("network") })).toMatch(/could not be checked/)
  })

  it("refuses to approve without the OTP when one is needed", async () => {
    const otp = pairOtp(OWNER, true)
    expect(await checkPairOtp(otp, undefined, async () => OWNER)).toMatch(/Enter the OTP/)
    expect(await checkPairOtp(otp, "short", async () => OWNER)).toMatch(/Enter the OTP/)
  })

  it("needs nothing when no OTP is asked for", async () => {
    expect(await checkPairOtp({ required: false }, undefined, async () => null)).toBeNull()
  })
})

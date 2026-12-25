import { describe, expect, it } from "vitest"

import { type BookingForAlert, type VendorAccount, newBookingMessage, reminderHours, trialEndingMessage, welcomeMessage } from "../lib/vendor-messages/messages"

const now = new Date("2027-01-14T05:00:00Z") // 10:30 in India
const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000)
const account = (over: Partial<VendorAccount> = {}): VendorAccount => ({
  slug: "saravana", industry: "restaurants", displayName: "Saravana  Mess\n", ownerName: "Karthik Raja", plan: "growth", billingCycle: "monthly",
  trialEndsAt: inDays(2), paidThrough: null, subscriptionStatus: "created", cancelRequestedAt: null, nextPlan: null, nextBillingCycle: null, nextPlanStartsAt: null, ...over,
})

describe("vendor welcome", () => {
  it("says which plan the trial is for and when it ends, in India time", () => {
    expect(welcomeMessage(account({ trialEndsAt: new Date("2027-02-12T20:00:00Z") }), now)).toEqual({ template: "eats_welcome_trial", parameters: ["Karthik", "Saravana Mess", "Growth", "13 Feb 2027"] })
  })
  it("has its own message for the free plan, and copes without a name", () => {
    expect(welcomeMessage(account({ plan: "free", trialEndsAt: null, ownerName: null }), now)).toEqual({ template: "eats_welcome_free", parameters: ["there", "Saravana Mess"] })
  })
  it("is for TanyEats only", () => {
    expect(welcomeMessage(account({ industry: "retail" }), now)).toBeNull()
  })
})

describe("vendor trial ending", () => {
  it("states the amount when a payment method is saved", () => {
    expect(trialEndingMessage(account({ subscriptionStatus: "authenticated" }), now)).toEqual({ template: "eats_trial_ending_charge", parameters: ["Saravana Mess", "16 Jan 2027", "Growth", "1,999"] })
    expect(trialEndingMessage(account({ subscriptionStatus: "authenticated", billingCycle: "yearly" }), now)?.parameters[3]).toBe("21,989")
  })
  it("uses the plan and cycle in force on the day of the charge", () => {
    const next = { nextPlan: "starter", nextBillingCycle: "monthly", nextPlanStartsAt: inDays(2) }
    expect(trialEndingMessage(account({ subscriptionStatus: "authenticated", billingCycle: "yearly", ...next }), now)?.parameters.slice(2)).toEqual(["Starter", "1,499"])
  })
  it("says the page goes offline when none is saved", () => {
    expect(trialEndingMessage(account(), now)).toEqual({ template: "eats_trial_ending_no_card", parameters: ["Saravana Mess", "16 Jan 2027"] })
  })
  it.each([
    ["more than 3 days away", { trialEndsAt: inDays(4) }],
    ["already over", { trialEndsAt: inDays(-1) }],
    ["already paid", { paidThrough: inDays(30), subscriptionStatus: "active" }],
    ["cancelled", { subscriptionStatus: "authenticated", cancelRequestedAt: now }],
    ["on the free plan", { plan: "free", trialEndsAt: null }],
    ["another product", { industry: "motors" }],
  ])("says nothing when %s", (_, over) => {
    expect(trialEndingMessage(account(over), now)).toBeNull()
  })
  it("goes out in the daytime only", () => {
    expect([2, 4, 14, 15].map((h) => reminderHours(new Date(Date.UTC(2027, 0, 14, h, 0))))).toEqual([false, true, true, false])
  })
})

describe("new booking alert", () => {
  const booking = (over: Partial<BookingForAlert> = {}): BookingForAlert => ({
    code: "U9U4FF", fulfilment: "visit", status: "confirmed", lines: [{ name: "Full Grooming", qty: 1, portion: "Small dog" }, { name: "Nail Trim", qty: 2 }],
    pincode: "600042", startsAt: new Date("2027-01-16T05:00:00Z"), ...over,
  })
  it("says what, when in India time, where and whether it is confirmed", () => {
    const m = newBookingMessage("Tany Pets Care", booking())!
    expect(m.template).toBe("expert_new_booking")
    expect(m.parameters.map((p) => p.replace(/\s/g, " "))).toEqual(["U9U4FF", "Tany Pets Care", "Full Grooming (Small dog), 2 x Nail Trim", "Sat, 16 Jan, 10:30 am", "600042", "Confirmed"])
    expect(newBookingMessage("Tany Pets Care", booking({ status: "new" }))!.parameters[5]).toBe("Waiting for you to accept")
  })
  it("has its own message for an influencer's request", () => {
    expect(newBookingMessage("Priya", booking({ fulfilment: "online", status: "new", startsAt: null }))).toEqual({ template: "expert_new_request", parameters: ["U9U4FF", "Priya", "Full Grooming (Small dog), 2 x Nail Trim"] })
  })
  it("never carries the customer's details, whatever the order holds", () => {
    const order = { ...booking(), customerName: "Meena Devi", customerPhone: "+919812345678", address: "12 Lake View Road", note: "Gate code 4411" }
    expect(JSON.stringify(newBookingMessage("Tany Pets Care", order))).not.toMatch(/Meena|98123|Lake|4411/)
  })
  it("keeps every value inside the service's 200 characters, and never empty", () => {
    const m = newBookingMessage(" ", booking({ pincode: null, lines: Array.from({ length: 30 }, (_, i) => ({ name: `Long service name ${i}`, qty: 1 })) }))!
    expect(m.parameters.every((p) => p.length > 0 && p.length <= 200)).toBe(true)
    expect(m.parameters[2].endsWith("...")).toBe(true)
  })
  it.each([["unpaid", { status: "pending_payment" }], ["cancelled", { status: "cancelled" }], ["already started", { status: "preparing" }], ["a delivery order", { fulfilment: "delivery" }]])("says nothing when %s", (_, over) => {
    expect(newBookingMessage("Tany Pets Care", booking(over))).toBeNull()
  })
})

import { describe, expect, it } from "vitest"

import { advanceDue, balanceDue, lineAdvance, paidOnline, readAdvance } from "../lib/experts/advance.ts"
import { addDays, bagDeposit, freeAgain, indiaToday, piecesFree, pickupProblem, planRental, readRental, returnDay, takenPickupDays } from "../lib/restaurant/rental.ts"

// 10:00 in India on 1 March 2027.
const NOW = Date.parse("2027-03-01T04:30:00Z")
const lehenga = { id: "11111111-1111-4111-8111-111111111111", name: "Red lehenga", details: { rental: { days: 3, deposit: 5000 } } }
const lipstick = { id: "22222222-2222-4222-8222-222222222222", name: "Lipstick", details: {} }

describe("rental days", () => {
  it("counts pickup and return days, then one cleaning day", () => {
    const terms = readRental({ days: 3, deposit: 0 })!
    expect(returnDay("2027-03-10", terms)).toBe("2027-03-12")
    expect(freeAgain("2027-03-10", terms)).toBe("2027-03-14")
    expect(addDays("2027-02-27", 2)).toBe("2027-03-01")
  })

  it("uses India's date", () => {
    expect(indiaToday(Date.parse("2027-03-01T19:00:00Z"))).toBe("2027-03-02")
  })

  it("refuses past, unreal and far-off pickup days", () => {
    expect(pickupProblem("2027-02-28", NOW)).toMatch(/from today/)
    expect(pickupProblem("2027-02-30", NOW)).toMatch(/Pick a pickup date/)
    expect(pickupProblem("2027-12-31", NOW)).toMatch(/180 days/)
    expect(pickupProblem("2027-03-01", NOW)).toBeNull()
  })

  it("lets rentals that never meet share one piece, and stops a third on a busy day", () => {
    const booked = [{ from: "2027-03-10", until: "2027-03-14", qty: 1 }]
    expect(piecesFree(1, booked, "2027-03-14", "2027-03-18", 1)).toBe(true)
    expect(piecesFree(1, booked, "2027-03-12", "2027-03-16", 1)).toBe(false)
    expect(piecesFree(2, booked, "2027-03-12", "2027-03-16", 1)).toBe(true)
    expect(piecesFree(2, [...booked, { from: "2027-03-13", until: "2027-03-15", qty: 1 }], "2027-03-11", "2027-03-14", 1)).toBe(false)
  })

  it("marks the pickup days that would run into a booking", () => {
    const taken = takenPickupDays(1, [{ from: "2027-03-10", until: "2027-03-14", qty: 1 }], { days: 3, deposit: 0 }, NOW, 20)
    expect(taken).toEqual(["2027-03-07", "2027-03-08", "2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13"])
  })
})

describe("a rental order", () => {
  it("is null for a sale", () => {
    expect(planRental([{ itemId: lipstick.id, qty: 1, rentFrom: null }], [lipstick], NOW)).toEqual({ ok: true, rental: null })
  })

  it("never mixes renting and buying", () => {
    const r = planRental([{ itemId: lipstick.id, qty: 1, rentFrom: null }, { itemId: lehenga.id, qty: 1, rentFrom: "2027-03-10" }], [lipstick, lehenga], NOW)
    expect(r.ok).toBe(false)
  })

  it("needs a pickup date for each rented piece", () => {
    expect(planRental([{ itemId: lehenga.id, qty: 1, rentFrom: null }], [lehenga], NOW)).toMatchObject({ ok: false, field: "rentFrom" })
  })

  it("adds up the deposit and the stretch of the order", () => {
    const r = planRental([{ itemId: lehenga.id, qty: 1, rentFrom: "2027-03-10" }, { itemId: lehenga.id, qty: 1, rentFrom: "2027-03-20" }], [lehenga], NOW)
    expect(r).toMatchObject({ ok: true, rental: { deposit: 10000, from: "2027-03-10", to: "2027-03-22" } })
    if (r.ok && r.rental) expect(r.rental.rows).toHaveLength(2)
  })

  it("a bag shows the same deposit", () => {
    expect(bagDeposit([{ itemId: lehenga.id, qty: 2, rentFrom: "2027-03-10" }], () => lehenga.details.rental)).toBe(10000)
  })
})

describe("an advance", () => {
  it("is a fixed amount or a percent, never more than the line", () => {
    expect(lineAdvance(readAdvance({ kind: "fixed", value: 5000 }), 25000, 1)).toBe(5000)
    expect(lineAdvance(readAdvance({ kind: "percent", value: 30 }), 25000, 2)).toBe(15000)
    expect(lineAdvance(readAdvance({ kind: "fixed", value: 9000 }), 4000, 1)).toBe(4000)
    expect(readAdvance({ kind: "percent", value: 120 })).toBeNull()
  })

  it("is what a booking pays online now, or nothing when no service asks for one", () => {
    expect(advanceDue([{ advance: { kind: "fixed", value: 5000 }, price: 25000, qty: 1 }, { advance: null, price: 3000, qty: 1 }], 28000)).toBe(5000)
    expect(advanceDue([{ advance: null, price: 3000, qty: 1 }], 3000)).toBe(0)
  })

  it("leaves a balance until the owner marks it received, and refunds only what was paid", () => {
    expect(balanceDue({ total: 28000, advance: 5000, paymentStatus: "paid" })).toBe(23000)
    expect(balanceDue({ total: 28000, advance: 5000, paymentStatus: "paid", balancePaidAt: new Date() })).toBe(0)
    expect(paidOnline({ total: 28000, advance: 5000 })).toBe(5000)
    expect(paidOnline({ total: 28000, advance: 0 })).toBe(28000)
  })
})

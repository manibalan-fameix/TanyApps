import { describe, expect, it } from "vitest"

import { joinQuestions, readLeadRequest } from "@/lib/leads/request"

// Monday 21 December 2026, 9 am in India.
const now = new Date("2026-12-21T09:00:00+05:30")
const hours = { mon: { open: "10:00", close: "19:00" }, tue: { open: "10:00", close: "19:00" } }
const base = { kind: "test_drive", carSlug: "swift", name: "Priya", phone: "90000 00101", date: "2026-12-22", time: "11:00" }
const read = (change: object = {}, h: typeof hours | null = hours) => readLeadRequest({ ...base, ...change }, h, now)

describe("a buyer's request from a car's page", () => {
  it("reads a test drive on the showroom's clock", () => {
    expect(read()).toEqual({ ok: true, lead: { source: "test_drive", carSlug: "swift", name: "Priya", phone: "+919000000101", preferredAt: new Date("2026-12-22T11:00:00+05:30"), message: null } })
  })

  it("needs no time for an enquiry", () => {
    expect(readLeadRequest({ kind: "enquiry", carSlug: "swift", name: "Priya", phone: "+919000000101" }, hours, now)).toMatchObject({ ok: true, lead: { source: "enquiry", preferredAt: null } })
  })

  it.each([
    ["no name", { name: " " }, "name"],
    ["a short number", { phone: "12345" }, "phone"],
    ["no date", { date: "" }, "date"],
    ["no time", { time: "" }, "time"],
    ["the past", { date: "2026-12-21", time: "08:00" }, "time"],
    ["too far ahead", { date: "2027-02-01" }, "date"],
    ["after closing", { time: "20:00" }, "time"],
    ["a closed day", { date: "2026-12-23" }, "time"],
  ])("refuses %s", (_name, change, field) => {
    expect(read(change)).toMatchObject({ ok: false, field })
  })

  it("takes any time when the showroom has not set its hours", () => {
    expect(read({ time: "20:00" }, null).ok).toBe(true)
  })

  it("keeps the question, and joins a second one to it", () => {
    const ask = (message: string) => readLeadRequest({ kind: "enquiry", carSlug: "swift", name: "Priya", phone: "9000000101", message }, hours, now)
    expect(ask(" Any accidents? ")).toMatchObject({ lead: { message: "Any accidents?" } })
    expect(ask("")).toMatchObject({ lead: { message: null } })
    expect(ask("x".repeat(601))).toMatchObject({ ok: false, field: "message" })
    expect(joinQuestions("Any accidents?", "Is the price fixed?")).toBe("Any accidents?\n\nIs the price fixed?")
    expect(joinQuestions("Any accidents?", "Any accidents?")).toBe("Any accidents?")
    expect(joinQuestions("Any accidents?", null)).toBe("Any accidents?")
  })

  it("cannot be used to fake a paid booking", () => {
    expect(read({ kind: "hold" }).ok).toBe(false)
  })
})

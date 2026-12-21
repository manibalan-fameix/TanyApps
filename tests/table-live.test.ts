import { describe, expect, it } from "vitest"

import { DUE_SOON, type LiveBooking, OVERSTAY, liveTable, readTablesView, walkInEnd } from "../lib/tables/live"
import type { TableStatus } from "../lib/tables/status"

const MIN = 60_000
const now = Date.parse("2026-12-18T14:00:00Z")
const t1 = { id: "T1", name: "T1", seats: 4, area: "Hall" }
const t2 = { ...t1, id: "T2", name: "T2" }
/** A booking from and until, in minutes from now. */
const b = (id: string, from: number, to: number, status: TableStatus = "confirmed", tables = [t1]): LiveBooking => ({ id, name: id, phone: "", guests: 2, note: "", date: "", time: "", code: id, start: now + from * MIN, end: now + to * MIN, status, tables })
const at = (...list: LiveBooking[]) => {
  const t = liveTable(t1, list, now)
  return [t.state, t.booking?.id ?? null, t.next?.id ?? null]
}

describe("a table right now", () => {
  it("is free without a booking, or with one later", () => {
    expect(at()).toEqual(["free", null, null])
    expect(at(b("late", 120, 210), b("soon", 16, 106))).toEqual(["free", null, "soon"])
    expect(at(b("other", 0, 90, "seated", [t2]))).toEqual(["free", null, null])
  })
  it("is booked from a little before the guests are due until their time is over", () => {
    expect(at(b("a", DUE_SOON / MIN, 105))).toEqual(["booked", "a", null])
    expect(at(b("a", -40, 50, "new"), b("c", 50, 140))).toEqual(["booked", "a", "c"])
    expect(at(b("a", -90, 0))).toEqual(["free", null, null])
  })
  it("is in use until staff say the guests left, also when early or over time", () => {
    expect(at(b("a", 30, 120, "seated"))).toEqual(["seated", "a", null])
    expect(at(b("a", -100, -10, "seated"), b("c", -10, 80))).toEqual(["seated", "a", "c"])
  })
  it("comes back when a tap was forgotten", () => expect(at(b("a", -400, -OVERSTAY / MIN, "seated"))).toEqual(["free", null, null]))
  it("covers every joined table", () => expect(liveTable(t2, [b("a", 0, 90, "seated", [t1, t2])], now).state).toBe("seated"))
})

describe("guests at the door", () => {
  it("keep the table for a sitting, or until the first next booking of any of their tables", () => {
    const free = liveTable(t1, [], now)
    const next = liveTable(t2, [b("a", 40, 130, "confirmed", [t2])], now)
    expect(walkInEnd([free], now, 90)).toBe(now + 90 * MIN)
    expect(walkInEnd([free, next], now, 90)).toBe(now + 40 * MIN)
  })
})

it("opens on the live view unless the list was picked", () => expect([undefined, "live", "list", "x"].map(readTablesView)).toEqual(["live", "live", "list", "live"]))

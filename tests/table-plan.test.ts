import { describe, expect, it } from "vitest"

import { istMoment } from "../lib/experts/slots"
import { orderSettingsSchema } from "../lib/restaurant/settings"
import { type Board, type Hold, type PlanTable, bestTables, bookingDays, choiceError, isBookingTime, seatsIn, slotState, tableNames, tableStates, tapTable } from "../lib/tables/plan"
import { tableRulesSchema } from "../lib/tables/settings"
import { holdsTable, staffStatuses } from "../lib/tables/status"

const t = (name: string, seats: number, area = "Hall"): PlanTable => ({ id: name, name, seats, area })
const day = { open: "11:00", close: "23:00" }
const hours = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }
const now = istMoment("2026-12-18", "18:10")!
const eight = istMoment("2026-12-18", "20:00")!
const HALF = 30 * 60_000
const plan = [t("T1", 2), t("T2", 2), t("T3", 4), t("T4", 4), t("T5", 8), t("R1", 4, "Rooftop")]
const board = (over: Partial<Omit<Board, "rules">> & { rules?: object } = {}): Board => ({ tables: plan, holds: [], hours, now, ...over, rules: tableRulesSchema.parse(over.rules ?? {}) })

describe("booking times", () => {
  it("offers times after the notice, ending before closing", () => {
    const today = bookingDays(board())[0]
    expect(today.date).toBe("2026-12-18")
    expect(today.starts[0]).toBe(istMoment("2026-12-18", "19:00")) // 18:10 plus 30 minutes' notice
    expect(today.starts.at(-1)).toBe(istMoment("2026-12-18", "21:30")) // 90 minutes before closing
  })
  it("refuses a time that is not offered: past, between steps, or too far ahead", () => {
    expect(isBookingTime(board(), eight)).toBe(true)
    for (const at of [now - HALF, eight + 60_000, eight + 30 * 86_400_000]) expect(isBookingTime(board(), at)).toBe(false)
  })
  it("keeps late hours after midnight", () => {
    const late = { open: "18:00", close: "02:00" }
    expect(isBookingTime(board({ hours: { fri: late } }), istMoment("2026-12-19", "00:30")!)).toBe(true)
  })
  it("offers nothing without opening hours", () => expect(bookingDays(board({ hours: null }))).toEqual([]))
})

describe("which tables a group sees", () => {
  it("marks a table taken only while it is held", () => {
    const holds: Hold[] = [["T3", eight, eight + 3 * HALF]]
    const b = board({ holds })
    expect(tableStates(b, eight, 4).get("T3")).toBe("taken")
    expect(tableStates(b, eight + 2 * HALF, 4).get("T3")).toBe("taken")
    expect(tableStates(b, eight + 3 * HALF, 4).get("T3")).toBe("free") // the next sitting starts as this one ends
    expect(tableStates(b, eight - 3 * HALF, 4).get("T3")).toBe("free")
  })
  it("keeps a table for eight from two guests, unless the owner allows it or has nothing smaller", () => {
    expect(tableStates(board(), eight, 2).get("T5")).toBe("large")
    expect(tableStates(board(), eight, 4).get("T5")).toBe("free")
    expect(tableStates(board({ rules: { keepLarge: false } }), eight, 2).get("T5")).toBe("free")
    expect(tableStates(board({ tables: [t("T5", 8)] }), eight, 2).get("T5")).toBe("free")
  })
  it("marks the smallest tables that seat everyone as the best fit", () => {
    const b = board()
    expect([...bestTables(b, tableStates(b, eight, 3), 3)]).toEqual(["T3", "T4", "R1"])
    expect(bestTables(b, tableStates(b, eight, 10), 10).size).toBe(0)
  })
  it("says when a time fills up", () => {
    const hold = (...ids: string[]) => board({ holds: ids.map((id): Hold => [id, eight, eight + 3 * HALF]) })
    expect(slotState(hold(), eight, 2)).toBe("open")
    expect(slotState(hold("T1", "T2", "T3", "T4"), eight, 2)).toBe("filling")
    expect(slotState(hold("T1", "T2", "T3", "T4", "R1"), eight, 2)).toBe("full")
    expect(slotState(hold("T5"), eight, 10)).toBe("open") // 4 + 4 + 2 joined in the hall
    expect(slotState(hold("T5", "T4"), eight, 10)).toBe("full") // 8 left in the hall, and the rooftop is another area
  })
})

describe("picking tables", () => {
  const tap = (guests: number, ...names: string[]) => names.reduce<PlanTable[]>((chosen, n) => tapTable(chosen, plan.find((p) => p.name === n)!, guests), []).map((x) => x.name)
  it("replaces the table once everyone has a seat, and joins while they do not", () => {
    expect(tap(2, "T1", "T2")).toEqual(["T2"])
    expect(tap(6, "T3", "T1")).toEqual(["T3", "T1"])
    expect(tap(6, "T3", "T1", "T1")).toEqual(["T3"])
  })
  it("drops a table nobody needs, and never joins two areas", () => {
    expect(tap(6, "T1", "T5")).toEqual(["T5"])
    expect(tap(6, "T3", "R1")).toEqual(["R1"])
  })
  it("refuses what the screen would not allow", () => {
    const rules = tableRulesSchema.parse({})
    const error = (guests: number, ...names: string[]) => choiceError(plan.filter((p) => names.includes(p.name)), plan, guests, rules)
    expect(error(2, "T1")).toBeNull()
    expect(error(6, "T3", "T1")).toBeNull()
    expect(error(2)).toMatch(/Pick a table/)
    expect(error(4, "T1")).toMatch(/at least 4/)
    expect(error(2, "T1", "T2")).toMatch(/more tables than/)
    expect(error(6, "T3", "R1")).toMatch(/same area/)
    expect(error(2, "T5")).toMatch(/larger groups/)
  })
})

describe("small things", () => {
  it("names tables and counts seats", () => {
    expect(tableNames([])).toBe("")
    expect(tableNames(plan.slice(0, 3))).toBe("T1, T2 and T3")
    expect(seatsIn(plan)).toBe(24)
  })
  it("a finished, missed, declined or cancelled booking gives its table back", () => {
    expect(["new", "confirmed", "seated", "completed", "no_show", "declined", "cancelled"].filter(holdsTable)).toEqual(["new", "confirmed", "seated"])
    expect(staffStatuses(false)).toEqual(["confirmed", "declined"])
  })
  it("restaurants that never set rules get the defaults", () => expect(orderSettingsSchema.parse({}).tables).toMatchObject({ enabled: true, sittingMinutes: 90, autoConfirm: true }))
})

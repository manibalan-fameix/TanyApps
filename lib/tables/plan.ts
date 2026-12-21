import type { BusinessHours } from "../hours"
import { type DaySlots, type SlotInput, bookableDays, isBookable } from "../experts/slots"
import { MAX_JOINED, type TableRules } from "./settings"

/** The seating plan: which tables are free, and which a group may take. Pure: the guest's screen and the server give the same answer. */

const MINUTE = 60_000

export type PlanTable = { id: string; area: string; name: string; seats: number }
/** A table that is taken: [table id, from, until] in epoch milliseconds. Never who took it. */
export type Hold = [tableId: string, start: number, end: number]
export type Board = { tables: PlanTable[]; holds: Hold[]; hours: BusinessHours | null; rules: TableRules; now: number }

const slotInput = ({ hours, rules, now }: Board): SlotInput => ({
  hours,
  rules: { slotMinutes: rules.slotMinutes, travelMinutes: 0, noticeHours: rules.noticeMinutes / 60, daysAhead: rules.daysAhead, autoConfirm: rules.autoConfirm },
  busy: [],
  minutes: rules.sittingMinutes,
  now,
})

/** Every day and time the restaurant takes bookings for, whether or not a table is left. The sitting ends by closing time. */
export const bookingDays = (board: Board): DaySlots[] => bookableDays(slotInput(board))
export const isBookingTime = (board: Board, start: number): boolean => isBookable(start, slotInput(board))
export const sittingEnd = (rules: TableRules, start: number): number => start + rules.sittingMinutes * MINUTE

/** The tables somebody holds during a period. */
export function takenBetween(holds: readonly Hold[], start: number, end: number): Set<string> {
  return new Set(holds.filter(([, from, to]) => from < end && to > start).map(([id]) => id))
}

/** The largest table a group this size is offered. Never smaller than the smallest table that seats them, so they always have one. */
export function largestFor(tables: readonly PlanTable[], guests: number, rules: Pick<TableRules, "keepLarge">): number {
  if (!rules.keepLarge) return Number.POSITIVE_INFINITY
  const enough = tables.filter((t) => t.seats >= guests).map((t) => t.seats)
  return Math.max(4, guests * 2, enough.length ? Math.min(...enough) : 0)
}

export const seatsIn = (tables: readonly Pick<PlanTable, "seats">[]) => tables.reduce((n, t) => n + t.seats, 0)

export type TableState = "free" | "taken" | "large"
/** What each table looks like to a group of this size at this time. */
export function tableStates(board: Board, start: number, guests: number): Map<string, TableState> {
  const taken = takenBetween(board.holds, start, sittingEnd(board.rules, start))
  const largest = largestFor(board.tables, guests, board.rules)
  return new Map(board.tables.map((t) => [t.id, taken.has(t.id) ? "taken" : t.seats > largest ? "large" : "free"]))
}

/** The free tables that fit a group best: the smallest that seat everyone. Empty when tables must be joined. */
export function bestTables(board: Board, states: ReadonlyMap<string, TableState>, guests: number): Set<string> {
  const fit = board.tables.filter((t) => states.get(t.id) === "free" && t.seats >= guests)
  const seats = Math.min(...fit.map((t) => t.seats))
  return new Set(fit.filter((t) => t.seats === seats).map((t) => t.id))
}

/** Tables grouped by area, in plan order. */
export function byArea<T extends { area: string }>(tables: readonly T[]): { area: string; tables: T[] }[] {
  const areas = new Map<string, T[]>()
  for (const t of tables) areas.set(t.area, [...(areas.get(t.area) ?? []), t])
  return [...areas].map(([area, list]) => ({ area, tables: list }))
}

export type SlotState = "open" | "filling" | "full"
/** How full the restaurant is for a group at a time: full when no table, or tables joined in one area, can seat them. */
export function slotState(board: Board, start: number, guests: number): SlotState {
  const states = tableStates(board, start, guests)
  const free = board.tables.filter((t) => states.get(t.id) === "free")
  const seated = byArea(free).some(({ tables }) => seatsIn([...tables].sort((a, b) => b.seats - a.seats).slice(0, MAX_JOINED)) >= guests)
  if (!seated) return "full"
  const offered = board.tables.filter((t) => states.get(t.id) !== "large").length
  return free.length * 3 <= offered && free.length < offered ? "filling" : "open"
}

/** The tables left once those nobody needs are dropped, earliest pick first. */
function trim(tables: PlanTable[], guests: number): PlanTable[] {
  let kept = tables
  for (const t of tables) {
    const without = kept.filter((k) => k.id !== t.id)
    if (seatsIn(without) >= guests) kept = without
  }
  return kept
}

/** A tap on a table. It joins the others while the group still needs seats; after that, or in another area, it replaces them. */
export function tapTable(chosen: PlanTable[], table: PlanTable, guests: number, most = MAX_JOINED): PlanTable[] {
  if (chosen.some((t) => t.id === table.id)) return chosen.filter((t) => t.id !== table.id)
  if (chosen.length === 0 || chosen[0].area !== table.area || seatsIn(chosen) >= guests || chosen.length >= most) return [table]
  const joined = [...chosen, table]
  return seatsIn(joined) >= guests ? trim(joined, guests) : joined
}

/** Why a guest cannot book these tables, or null. Whether they are still free is settled by the database. */
export function choiceError(chosen: PlanTable[], all: PlanTable[], guests: number, rules: TableRules): string | null {
  if (chosen.length === 0) return "Pick a table."
  if (chosen.length > MAX_JOINED) return `You can join up to ${MAX_JOINED} tables. Please call us for a larger group.`
  if (new Set(chosen.map((t) => t.area)).size > 1) return "Pick tables in the same area."
  if (seatsIn(chosen) < guests) return `Pick tables with at least ${guests} seats.`
  if (trim(chosen, guests).length < chosen.length) return "You picked more tables than you need."
  if (chosen.some((t) => t.seats > largestFor(all, guests, rules))) return "That table is kept for larger groups."
  return null
}

/** "T4", or "T4 and T5". */
export function tableNames(tables: readonly { name: string }[]): string {
  const names = tables.map((t) => t.name)
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}
export const guestsLabel = (n: number) => `${n} ${n === 1 ? "guest" : "guests"}`

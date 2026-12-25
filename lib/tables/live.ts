import type { EditableBooking } from "../../components/tables/booking-sheet"
import type { PlanTable } from "./plan"
import type { TableStatus } from "./status"

/** The restaurant floor right now: which tables are free, kept for guests about to come, or in use. Pure, so the screen and the server agree. */

const MINUTE = 60_000
/** A booked table stops being free this long before its guests are due. */
export const DUE_SOON = 15 * MINUTE
/** Guests who stay past their time keep the table until staff say they left, at most this long. So a forgotten tap does not fill tomorrow's floor. */
export const OVERSTAY = 3 * 60 * MINUTE

/** A booking that holds a table now or later today. Has guest details: for the restaurant's own staff only. */
export type LiveBooking = EditableBooking & { start: number; end: number; code: string; status: TableStatus }
export type LiveFloor = { tables: PlanTable[]; bookings: LiveBooking[]; sittingMinutes: number; now: number }

export type LiveState = "free" | "booked" | "seated"
export type LiveTable = PlanTable & { state: LiveState; /** Who has the table, unless it is free. */ booking: LiveBooking | null; /** Who comes after them. */ next: LiveBooking | null }

export function liveTable(table: PlanTable, bookings: readonly LiveBooking[], now: number): LiveTable {
  const mine = bookings.filter((b) => b.tables.some((t) => t.id === table.id)).sort((a, b) => a.start - b.start)
  const waiting = mine.filter((b) => b.status !== "seated" && b.end > now)
  const seated = mine.findLast((b) => b.status === "seated" && b.end + OVERSTAY > now)
  if (seated) return { ...table, state: "seated", booking: seated, next: waiting[0] ?? null }
  if (waiting[0] && waiting[0].start <= now + DUE_SOON) return { ...table, state: "booked", booking: waiting[0], next: waiting[1] ?? null }
  return { ...table, state: "free", booking: null, next: waiting[0] ?? null }
}

export const liveTables = (floor: LiveFloor): LiveTable[] => floor.tables.map((t) => liveTable(t, floor.bookings, floor.now))

/** When guests who sit down now must leave by: a normal sitting, or earlier when one of their tables is booked next. */
export function walkInEnd(tables: readonly LiveTable[], now: number, sittingMinutes: number): number {
  return Math.min(now + sittingMinutes * MINUTE, ...tables.flatMap((t) => (t.next ? [t.next.start] : [])))
}

/** How Table bookings is shown, remembered per browser. A cookie, so the server draws the right view first time. */
export type TablesViewName = "live" | "list"
export const TABLES_VIEW_COOKIE = "tables_view"
export const readTablesView = (value: string | undefined): TablesViewName => (value === "list" ? "list" : "live")

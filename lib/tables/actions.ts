"use server"

import { and, desc, eq, gte } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { audit } from "../core/audit"
import { industrySession } from "../core/guards"
import { tableBookings } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { istMoment } from "../experts/slots"
import type { LiveFloor } from "./live"
import type { Board } from "./plan"
import { type TableStatus, staffStatuses } from "./status"
import { addTables, loadBoard, loadLiveFloor, removeTable, saveStaffBooking, seatWalkIn, setStatus, updateTable } from "./store"

type Result = { ok: true } | { ok: false; error: string }
const uuid = z.string().uuid()
const denied = { ok: false as const, error: "Please sign in again." }
const managersOnly = { ok: false as const, error: "Only the owner or a manager can change this." }
const missing = { ok: false as const, error: "Booking not found." }

/** The signed-in restaurant. The business comes from the session, never from the request. */
const session = () => industrySession("restaurants")

function refresh() {
  for (const p of ["/table-bookings", "/table-bookings/tables"]) revalidatePath(p)
}

/** A change to the tables, by the owner or a manager. */
async function asManager(change: (dealerId: string) => Promise<Result>): Promise<Result> {
  const s = await session()
  if (!s) return denied
  if (!s.manages) return managersOnly
  const res = await change(s.dealer.id)
  if (res.ok) refresh()
  return res
}

// ---------- bookings (owner and staff) ----------

export async function setTableBookingStatus(id: string, status: string): Promise<Result> {
  const s = await session()
  if (!s) return denied
  if (!uuid.safeParse(id).success) return missing
  const db = scopedDb(s.dealer.id)
  const [booking] = await db.tableBookings.select(eq(tableBookings.id, id), { limit: 1 })
  if (!booking) return missing
  if (!staffStatuses(booking.code !== null).includes(status as TableStatus)) return { ok: false, error: "Pick a status from the list." }
  const res = await setStatus(s.dealer.id, id, status as TableStatus)
  if (!res.ok) return res
  await audit(db, { actorType: "user", actorId: s.userId, action: "table_booking.status", entity: "table_booking", entityId: id, diff: { from: booking.status, to: status } })
  refresh()
  return { ok: true }
}

const staffBookingSchema = z.object({
  id: uuid.nullable(),
  date: z.string(),
  time: z.string(),
  guests: z.number({ error: "Enter the number of guests." }).int("Enter the number of guests.").min(1, "At least 1 guest.").max(200, "At most 200 guests."),
  tableIds: z.array(uuid).min(1, "Pick a table.").max(20, "Pick at most 20 tables."),
  name: z.string().trim().min(1, "Enter the guest's name.").max(60, "Keep the name under 60 characters."),
  phone: z.union([z.literal(""), z.string().trim().regex(/^[0-9+\s-]{10,15}$/, "Enter a valid phone number, or leave it empty.")]),
  note: z.string().trim().max(300, "Keep the note under 300 characters."),
})

/** Adds a booking staff took by phone or at the door, or changes one. */
export async function saveTableBooking(input: unknown): Promise<Result> {
  const s = await session()
  if (!s) return denied
  const parsed = staffBookingSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { id, date, time, guests, tableIds, ...guest } = parsed.data
  const start = istMoment(date, time)
  if (start === null) return { ok: false, error: "Pick a date and time." }
  const now = Date.now()
  // A walk-in is often written down a little after they sat.
  if (start < now - 6 * 3_600_000) return { ok: false, error: "That time has passed." }
  if (start > now + 366 * 86_400_000) return { ok: false, error: "Pick a date within a year." }
  const db = scopedDb(s.dealer.id)
  if (id && (await db.tableBookings.count(eq(tableBookings.id, id))) === 0) return missing
  const res = await saveStaffBooking(s.dealer, id, { start, guests, tableIds }, guest)
  if (!res.ok) return { ok: false, error: res.error }
  await audit(db, { actorType: "user", actorId: s.userId, action: id ? "table_booking.changed" : "table_booking.added", entity: "table_booking", entityId: res.id, diff: { startsAt: new Date(start).toISOString(), guests } })
  refresh()
  return { ok: true }
}

/** The tables and who holds them now, for the booking form. */
export async function fetchBoard(): Promise<{ ok: true; board: Board } | { ok: false; error: string }> {
  const s = await session()
  return s ? { ok: true, board: await loadBoard(s.dealer) } : denied
}

/** The floor right now, for the live view. */
export async function fetchLiveFloor(): Promise<{ ok: true; floor: LiveFloor } | { ok: false; error: string }> {
  const s = await session()
  return s ? { ok: true, floor: await loadLiveFloor(s.dealer) } : denied
}

const walkInSchema = staffBookingSchema.pick({ guests: true, tableIds: true, phone: true }).extend({ name: z.string().trim().max(60, "Keep the name under 60 characters.") })

/** Seats guests who came without a booking. */
export async function seatGuests(input: unknown): Promise<Result> {
  const s = await session()
  if (!s) return denied
  const parsed = walkInSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { guests, tableIds, name, phone } = parsed.data
  const res = await seatWalkIn(s.dealer, { guests, tableIds }, { name: name || "Walk-in", phone, note: "" })
  if (!res.ok) return { ok: false, error: res.error }
  await audit(scopedDb(s.dealer.id), { actorType: "user", actorId: s.userId, action: "table_booking.walk_in", entity: "table_booking", entityId: res.id, diff: { guests } })
  refresh()
  return { ok: true }
}

export type TableAlert = { id: string; guests: number; startsAt: string; tables: string[]; waiting: boolean; createdAt: string }

/** Guests' table bookings made after `since`, for the live alert. `active` is false for a business that has no table bookings. */
export async function fetchTableAlerts(since: string | null): Promise<{ active: false } | { active: true; alerts: TableAlert[] }> {
  const s = await session()
  if (!s) return { active: false }
  const after = since ? new Date(since) : null
  const byGuest = eq(tableBookings.source, "guest")
  // The database keeps microseconds and `since` only milliseconds, so start from the next millisecond.
  const rows = await scopedDb(s.dealer.id).tableBookings.select(after && !Number.isNaN(after.getTime()) ? and(gte(tableBookings.createdAt, new Date(after.getTime() + 1)), byGuest) : byGuest, { orderBy: [desc(tableBookings.createdAt)], limit: 10 })
  return {
    active: true,
    alerts: rows.map((b) => ({
      id: b.id,
      guests: b.guests,
      startsAt: (b.startsAt ?? new Date(istMoment(b.bookingDate, b.bookingTime) ?? b.createdAt)).toISOString(),
      tables: b.tables.map((t) => t.name),
      waiting: b.status === "new",
      createdAt: b.createdAt.toISOString(),
    })),
  }
}

// ---------- tables (owner) ----------

const area = z.string().trim().min(1, "Name the area, such as Main hall.").max(40, "Keep the area under 40 characters.")
const seats = z.number({ error: "Enter the number of seats." }).int("Enter the number of seats.").min(1, "A table needs at least 1 seat.").max(50, "A table can have up to 50 seats.")
const addSchema = z.object({
  area,
  seats,
  prefix: z.string().trim().max(10, "Keep the table name under 10 characters."),
  from: z.number({ error: "Enter the first number." }).int("Enter the first number.").min(1, "Start from 1 or more.").max(999, "Start below 1000."),
  count: z.number({ error: "Enter how many tables." }).int("Enter how many tables.").min(1, "Add at least 1 table.").max(50, "Add up to 50 tables at a time."),
})
const editSchema = z.object({ area, seats, name: z.string().trim().min(1, "Name the table.").max(14, "Keep the name under 14 characters.") })

export async function addDiningTables(input: unknown): Promise<Result> {
  const parsed = addSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  return asManager((id) => addTables(id, parsed.data))
}

export async function editDiningTable(tableId: string, input: unknown): Promise<Result> {
  const parsed = editSchema.safeParse(input)
  if (!parsed.success || !uuid.safeParse(tableId).success) return { ok: false, error: parsed.error?.issues[0].message ?? "Table not found." }
  return asManager((id) => updateTable(id, tableId, parsed.data))
}

/** Stops or restarts online booking of one table. Bookings it already has stay. */
export async function setDiningTableActive(tableId: string, isActive: boolean): Promise<Result> {
  if (!uuid.safeParse(tableId).success) return { ok: false, error: "Table not found." }
  return asManager((id) => updateTable(id, tableId, { isActive: Boolean(isActive) }))
}

export async function deleteDiningTable(tableId: string): Promise<Result> {
  if (!uuid.safeParse(tableId).success) return { ok: false, error: "Table not found." }
  return asManager((id) => removeTable(id, tableId))
}

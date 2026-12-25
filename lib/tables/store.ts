import { and, asc, eq, gt, inArray, lt, lte, or } from "drizzle-orm"

import { isUniqueViolation, pgCode, pgConstraint } from "../cabs/pg"
import { phoneLookupHash } from "../db/sealed"
import { diningTables, tableBookings, tableHolds } from "../db/schema"
import { scopedDb, scopedTransaction, type ScopedDb } from "../db/scoped"
import { istClock, istDate } from "../experts/slots"
import { type BusinessHours, isOpenAt } from "../hours"
import { newOrderCode } from "../restaurant/orders"
import { readOrderSettings } from "../restaurant/settings"
import { type LiveBooking, type LiveFloor, OVERSTAY, liveTables, walkInEnd } from "./live"
import { type Board, type Hold, type PlanTable, choiceError, isBookingTime, sittingEnd } from "./plan"
import type { TableRules } from "./settings"
import { type TableStatus, holdsTable } from "./status"

/** A restaurant's tables and who holds them. Every read and write goes through scopedDb. */

const DAY = 86_400_000

export type TableBooking = typeof tableBookings.$inferSelect
export type DiningTable = typeof diningTables.$inferSelect
type Restaurant = { id: string; businessHours?: unknown; orderSettings: unknown }

export const TABLE_TAKEN = "That table was just taken. Please pick another."

/** Every table, in plan order. */
export const listTables = (dealerId: string, db: ScopedDb = scopedDb(dealerId)): PromiseLike<DiningTable[]> =>
  db.diningTables.select(undefined, { orderBy: [asc(diningTables.position), asc(diningTables.createdAt), asc(diningTables.name)] })

const planTable = (t: DiningTable): PlanTable => ({ id: t.id, area: t.area, name: t.name, seats: t.seats })

/** What the seating plan needs: tables, when each is taken, hours and rules. Holds no guest details, so it can go to any visitor. */
export async function loadBoard(dealer: Restaurant, now = Date.now()): Promise<Board> {
  const db = scopedDb(dealer.id)
  const rules = readOrderSettings(dealer.orderSettings).tables
  const [tables, holds] = await Promise.all([
    listTables(dealer.id, db),
    db.tableHolds.select(and(eq(tableHolds.isActive, true), gt(tableHolds.endsAt, new Date(now)), lt(tableHolds.startsAt, new Date(now + (rules.daysAhead + 2) * DAY)))),
  ])
  return {
    tables: tables.filter((t) => t.isActive).map(planTable),
    holds: holds.map((h): Hold => [h.tableId, h.startsAt.getTime(), h.endsAt.getTime()]),
    hours: (dealer.businessHours as BusinessHours | null | undefined) ?? null,
    rules,
    now,
  }
}

export type Guest = { name: string; phone: string; note: string }
export type Sitting = { start: number; guests: number; tableIds: string[] }
type Saved = { ok: true; id: string; code: string } | { ok: false; error: string; /** The table or time must be picked again. */ retry?: true }

/** Two bookings for one table, refused by the database (table_holds_no_overlap_ex), or a table removed meanwhile. */
const isTaken = (e: unknown) => pgCode(e) === "23P01" || pgCode(e) === "23503"
const isDeadlock = (e: unknown) => pgCode(e) === "40P01"

/** Runs a change that takes tables. Nothing is saved unless all of it is. */
async function taking(dealerId: string, work: (db: ScopedDb, code: string) => Promise<{ id: string; code: string }>): Promise<Saved> {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      return { ok: true, ...(await scopedTransaction(dealerId, (db) => work(db, newOrderCode()))) }
    } catch (e) {
      if (isTaken(e)) return { ok: false, error: TABLE_TAKEN, retry: true }
      // A code already in use, or two bookings that waited on each other: nothing was saved, so try again.
      if (isDeadlock(e) || (isUniqueViolation(e) && pgConstraint(e) === "table_bookings_code_uq")) continue
      throw e
    }
  }
  return { ok: false, error: "Many people are booking right now. Please try again." }
}

/** Bookings that want the same table queue for it; the database then refuses all but the first. */
async function hold(db: ScopedDb, bookingId: string, tables: PlanTable[], startsAt: Date, endsAt: Date) {
  await db.lockDiningTables(tables.map((t) => t.id))
  for (const t of tables) await db.tableHolds.insert({ bookingId, tableId: t.id, startsAt, endsAt })
}

const when = (start: number, rules: TableRules) => ({ startsAt: new Date(start), endsAt: new Date(sittingEnd(rules, start)), bookingDate: istDate(start), bookingTime: istClock(start) })

/** Bookings one phone number may have coming up, so nobody fills a restaurant from one phone. */
export const MAX_UPCOMING = 3

/** A guest's booking. Everything they sent is checked again here; the database settles who gets the table. */
export async function bookTable(dealer: Restaurant, sitting: Sitting, guest: Guest, now = Date.now()): Promise<Saved> {
  const board = await loadBoard(dealer, now)
  const { rules } = board
  if (!rules.enabled) return { ok: false, error: "Table booking is closed right now. Please call us." }
  if (sitting.guests > rules.maxGuests) return { ok: false, error: `For more than ${rules.maxGuests} guests, please call us.` }
  if (!isBookingTime(board, sitting.start)) return { ok: false, error: "That time is no longer open. Please pick another.", retry: true }
  const ids = new Set(sitting.tableIds)
  const tables = board.tables.filter((t) => ids.has(t.id))
  if (tables.length !== ids.size) return { ok: false, error: TABLE_TAKEN, retry: true }
  const wrong = choiceError(tables, board.tables, sitting.guests, rules)
  if (wrong) return { ok: false, error: wrong, retry: true }
  const phoneHash = phoneLookupHash(guest.phone)
  const upcoming = await scopedDb(dealer.id).tableBookings.count(and(eq(tableBookings.phoneHash, phoneHash), eq(tableBookings.source, "guest"), inArray(tableBookings.status, ["new", "confirmed"]), gt(tableBookings.startsAt, new Date(now))))
  if (upcoming >= MAX_UPCOMING) return { ok: false, error: `This number already has ${MAX_UPCOMING} bookings coming up. Please call us for more.` }
  const at = when(sitting.start, rules)
  return taking(dealer.id, async (db, code) => {
    const [row] = await db.tableBookings.insert({ ...guest, phoneHash, guests: sitting.guests, ...at, tables, code, source: "guest", status: rules.autoConfirm ? "confirmed" : "new" }).returning({ id: tableBookings.id })
    await hold(db, row.id, tables, at.startsAt, at.endsAt)
    return { id: row.id, code }
  })
}

/**
 * A booking staff write down or change (a phone call, a walk-in, a request that now gets a table). They may pick any time and any free
 * tables, whatever the guests' rules say.
 */
export async function saveStaffBooking(dealer: Restaurant, id: string | null, sitting: Sitting, guest: Guest): Promise<Saved> {
  const { tables: rules } = readOrderSettings(dealer.orderSettings)
  const ids = new Set(sitting.tableIds)
  const tables = (await listTables(dealer.id)).filter((t) => ids.has(t.id)).map(planTable)
  if (tables.length === 0 || tables.length !== ids.size) return { ok: false, error: "Pick a table." }
  const phoneHash = guest.phone ? phoneLookupHash(guest.phone) : null
  const at = when(sitting.start, rules)
  const values = { ...guest, phoneHash, guests: sitting.guests, ...at, tables }
  return taking(dealer.id, async (db, code) => {
    if (!id) {
      const [row] = await db.tableBookings.insert({ ...values, code, source: "staff", status: "confirmed" }).returning({ id: tableBookings.id })
      await hold(db, row.id, tables, at.startsAt, at.endsAt)
      return { id: row.id, code }
    }
    const [before] = await db.tableBookings.select(eq(tableBookings.id, id), { limit: 1 })
    if (!before) throw new Error("booking not found")
    const status = holdsTable(before.status) && before.code ? before.status : "confirmed"
    const kept = before.code ?? code
    // Locks the booking first, so a guest cancelling at the same moment waits for this change.
    await db.tableBookings.update({ ...values, code: kept, status }, eq(tableBookings.id, id))
    await db.tableHolds.delete(eq(tableHolds.bookingId, id))
    await hold(db, id, tables, at.startsAt, at.endsAt)
    return { id, code: kept }
  })
}

/** The floor right now, with the guests' details: for the restaurant's own staff only. A closed table shows while somebody has it. */
export async function loadLiveFloor(dealer: Restaurant, now = Date.now()): Promise<LiveFloor> {
  const db = scopedDb(dealer.id)
  const [tables, rows] = await Promise.all([
    listTables(dealer.id, db),
    db.tableBookings.select(and(inArray(tableBookings.status, ["new", "confirmed", "seated"]), gt(tableBookings.endsAt, new Date(now - OVERSTAY)), lt(tableBookings.startsAt, new Date(now + DAY / 2)))),
  ])
  const bookings = rows.flatMap((b): LiveBooking[] =>
    b.startsAt && b.endsAt
      ? [{ id: b.id, name: b.name, phone: b.phone, guests: b.guests, note: b.note, date: b.bookingDate, time: b.bookingTime, start: b.startsAt.getTime(), end: b.endsAt.getTime(), tables: b.tables, code: b.code ?? "", status: b.status as TableStatus }]
      : [],
  )
  const inUse = new Set(liveTables({ tables: tables.map(planTable), bookings, sittingMinutes: 0, now }).flatMap((t) => (t.state === "free" ? [] : [t.id])))
  return { tables: tables.filter((t) => t.isActive || inUse.has(t.id)).map(planTable), bookings, sittingMinutes: readOrderSettings(dealer.orderSettings).tables.sittingMinutes, now }
}

/** How many tables are free this moment, for guests: the number only. Null when it is not shown: closed now, bookings off, no tables, or the owner hides it. */
export async function tablesFreeNow(dealer: Restaurant, now = Date.now()): Promise<number | null> {
  const { tables: rules } = readOrderSettings(dealer.orderSettings)
  if (!rules.enabled || !rules.showFree || !isOpenAt(dealer.businessHours as BusinessHours | null | undefined, new Date(now))) return null
  const floor = await loadLiveFloor(dealer, now)
  return floor.tables.length ? liveTables(floor).filter((t) => t.state === "free").length : null
}

/** Guests at the door sit down now. Their table is kept for a normal sitting, or until its next booking. */
export async function seatWalkIn(dealer: Restaurant, party: { guests: number; tableIds: string[] }, guest: Guest, now = Date.now()): Promise<Saved> {
  const floor = await loadLiveFloor(dealer, now)
  const ids = new Set(party.tableIds)
  const chosen = liveTables(floor).filter((t) => ids.has(t.id))
  if (chosen.length === 0 || chosen.length !== ids.size) return { ok: false, error: "Pick a table." }
  const busy = chosen.find((t) => t.state !== "free")
  if (busy) return { ok: false, error: `Table ${busy.name} is no longer free. Please pick another.`, retry: true }
  const tables = chosen.map(({ id, area, name, seats }): PlanTable => ({ id, area, name, seats }))
  const startsAt = new Date(now)
  const endsAt = new Date(walkInEnd(chosen, now, floor.sittingMinutes))
  return taking(dealer.id, async (db, code) => {
    const [row] = await db.tableBookings
      .insert({ ...guest, phoneHash: guest.phone ? phoneLookupHash(guest.phone) : null, guests: party.guests, bookingDate: istDate(now), bookingTime: istClock(now), startsAt, endsAt, tables, code, source: "staff", status: "seated" })
      .returning({ id: tableBookings.id })
    await hold(db, row.id, tables, startsAt, endsAt)
    return { id: row.id, code }
  })
}

/** Changes a booking's status and frees or takes back its tables with it. */
export async function setStatus(dealerId: string, id: string, status: TableStatus): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await taking(dealerId, async (db) => {
    await db.tableBookings.update({ status }, eq(tableBookings.id, id))
    const keeps = holdsTable(status)
    if (keeps) {
      const holds = await db.tableHolds.select(eq(tableHolds.bookingId, id))
      if (holds.length) await db.lockDiningTables(holds.map((h) => h.tableId))
    }
    await db.tableHolds.update({ isActive: keeps }, eq(tableHolds.bookingId, id))
    return { id, code: "" }
  })
  return res.ok ? { ok: true } : { ok: false, error: res.retry ? "That table has another booking at this time. Edit the booking to pick another table." : res.error }
}

/** A guest gives up their own booking, up to its start. */
export async function cancelByGuest(dealerId: string, code: string, now = Date.now()): Promise<boolean> {
  return scopedTransaction(dealerId, async (db) => {
    const gone = await db.tableBookings
      .update({ status: "cancelled" }, and(eq(tableBookings.code, code), inArray(tableBookings.status, ["new", "confirmed"]), gt(tableBookings.startsAt, new Date(now)))!)
      .returning({ id: tableBookings.id })
    if (gone.length !== 1) return false
    await db.tableHolds.update({ isActive: false }, eq(tableHolds.bookingId, gone[0].id))
    return true
  })
}

export async function bookingByCode(dealerId: string, code: string): Promise<TableBooking | null> {
  const [row] = await scopedDb(dealerId).tableBookings.select(eq(tableBookings.code, code), { limit: 1 })
  return row ?? null
}

/** A signed-in guest's bookings that are still to come, soonest first. */
export const upcomingFor = (dealerId: string, e164: string, now = Date.now()) =>
  scopedDb(dealerId).tableBookings.select(
    and(eq(tableBookings.phoneHash, phoneLookupHash(e164)), inArray(tableBookings.status, ["new", "confirmed", "seated"]), gt(tableBookings.endsAt, new Date(now))),
    { orderBy: [asc(tableBookings.startsAt)], limit: 5 },
  )

// ---------- the owner's tables ----------

export const MAX_TABLES = 200

type Change = { ok: true } | { ok: false; error: string }
const nameTaken = (e: unknown): Change => {
  if (isUniqueViolation(e)) return { ok: false, error: "You already have a table with that name." }
  throw e
}

/** Adds tables numbered from a start: "T" from 5, three times, makes T5, T6 and T7. */
export async function addTables(dealerId: string, input: { area: string; seats: number; prefix: string; from: number; count: number }): Promise<Change> {
  try {
    return await scopedTransaction(dealerId, async (db): Promise<Change> => {
      const all = await listTables(dealerId, db)
      if (all.length + input.count > MAX_TABLES) return { ok: false, error: `You can have up to ${MAX_TABLES} tables.` }
      const last = Math.max(0, ...all.map((t) => t.position))
      for (let i = 0; i < input.count; i++) await db.diningTables.insert({ area: input.area, seats: input.seats, name: `${input.prefix}${input.from + i}`, position: last + i + 1 })
      return { ok: true }
    })
  } catch (e) {
    return nameTaken(e)
  }
}

export async function updateTable(dealerId: string, id: string, set: Partial<Pick<DiningTable, "area" | "name" | "seats" | "isActive">>): Promise<Change> {
  try {
    await scopedDb(dealerId).diningTables.update(set, eq(diningTables.id, id))
    return { ok: true }
  } catch (e) {
    return nameTaken(e)
  }
}

/** Removes a table nobody has coming up. Past bookings keep its name. */
export async function removeTable(dealerId: string, id: string, now = Date.now()): Promise<Change> {
  try {
    await scopedTransaction(dealerId, async (db) => {
      await db.tableHolds.delete(and(eq(tableHolds.tableId, id), or(eq(tableHolds.isActive, false), lte(tableHolds.endsAt, new Date(now))))!)
      await db.diningTables.delete(eq(diningTables.id, id))
    })
    return { ok: true }
  } catch (e) {
    // A hold that is still to come keeps the table, also one made this very moment.
    if (pgCode(e) === "23503") return { ok: false, error: "This table has bookings coming up. Move them first, or stop taking new bookings for it." }
    throw e
  }
}

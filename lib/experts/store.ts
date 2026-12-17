import { and, asc, eq, gt, isNull, lt, ne, sql } from "drizzle-orm"

import { pgCode } from "../cabs/pg"
import { decrypt, encrypt } from "../crypto"
import { appointments, expertSettings } from "../db/schema"
import { scopedDb, type ScopedDb } from "../db/scoped"
import { hashRiderToken, newRiderToken } from "../core/tracking/fix"
import type { BusinessHours } from "../hours"
import { calendarAddress, joinSpans } from "./calendar"
import { type BusyResult, fetchBusy } from "./busy"
import { type GoogleLink, accessEnded, createBookingsCalendar, deleteBookingsCalendar, googleAccess, googleBusy, googleCalendarConfig, packGoogle, revokeGoogle, unpackGoogle } from "./google"
import { type BookingRules, readBookingRules } from "./settings"
import { type DaySlots, type SlotInput, type Span, bookableDays, isBookable } from "./slots"

/** What a professional's calendar holds, and changes to it. Every read and write goes through scopedDb. */

const MINUTE = 60_000
const DAY = 86_400_000

export type Appointment = typeof appointments.$inferSelect
type Row = typeof expertSettings.$inferSelect

async function settingsRow(dealerId: string): Promise<Row | null> {
  const [row] = await scopedDb(dealerId).expertSettings.select(undefined, { limit: 1 })
  return row ?? null
}

/** Writes only the given columns, creating the row the first time. */
async function patch(dealerId: string, set: Partial<Omit<Row, "dealerId">>): Promise<void> {
  const values = { ...set, updatedAt: new Date() }
  await scopedDb(dealerId).expertSettings.insert(values).onConflictDoUpdate({ target: expertSettings.dealerId, set: values })
}

export const bookingRules = async (dealerId: string): Promise<BookingRules> => readBookingRules((await settingsRow(dealerId))?.rules)
export const saveBookingRules = (dealerId: string, rules: BookingRules) => patch(dealerId, { rules })

// ---------- the private link the owner adds to their own calendar ----------

/** The secret part of the calendar link, or null while the owner has not asked for one. */
export async function feedToken(dealerId: string): Promise<string | null> {
  const row = await settingsRow(dealerId)
  if (!row?.feedTokenEnc) return null
  try {
    return decrypt(row.feedTokenEnc, dealerId)
  } catch {
    return null // unreadable (a changed key): the owner makes a new one
  }
}

/** Makes a new link. An earlier one stops working. */
export async function newFeedToken(dealerId: string): Promise<string> {
  const token = newRiderToken()
  await patch(dealerId, { feedTokenHash: await hashRiderToken(token), feedTokenEnc: encrypt(token, dealerId) })
  return token
}

/** Whether this is the business's current calendar link. */
export async function isFeedToken(dealerId: string, token: string): Promise<boolean> {
  return (await scopedDb(dealerId).expertSettings.count(eq(expertSettings.feedTokenHash, await hashRiderToken(token)))) === 1
}

// ---------- the owner's own calendar ----------

/** How far ahead busy times are kept: past the furthest bookable day, with room for a long visit. */
const BUSY_WINDOW = 95 * DAY
/** A failed read is not tried again on every visitor's request. */
const RETRY_AFTER = MINUTE

export type LinkedCalendar = { connected: boolean; /** The Google account, when connected with Google rather than by a secret address. */ google: string | null; checkedAt: Date | null; error: string | null }

export async function linkedCalendar(dealerId: string): Promise<LinkedCalendar> {
  const row = await settingsRow(dealerId)
  const link = linkOf(dealerId, row)
  return { connected: Boolean(row?.busyUrlEnc), google: link ? link.email || "Google" : null, checkedAt: row?.busyCheckedAt ?? null, error: row?.busyError ?? null }
}

/** Connects a calendar by its secret address, after proving it can be read. */
export async function connectCalendar(dealerId: string, input: string, now = Date.now()): Promise<{ ok: true } | { ok: false; error: string }> {
  const address = calendarAddress(input)
  if (!address.ok) return address
  const read = await fetchBusy(address.url, now - DAY, now + BUSY_WINDOW)
  if (!read.ok) return read
  await patch(dealerId, { busyUrlEnc: encrypt(address.url, dealerId), busy: read.busy, busyCheckedAt: new Date(now), busyError: null })
  return { ok: true }
}

/** Forgets the calendar. With Google, Tany's bookings calendar is removed there too, and Tany's access is given up. */
export async function disconnectCalendar(dealerId: string): Promise<void> {
  const link = await googleLink(dealerId)
  await patch(dealerId, { busyUrlEnc: null, busy: [], busyCheckedAt: null, busyError: null })
  const config = googleCalendarConfig()
  if (!link || !config) return
  // Google being slow or down, or access already removed there, never keeps the owner connected.
  await googleAccess(config, link.refreshToken).then((access) => deleteBookingsCalendar(access, link.calendarId)).catch(() => {})
  await revokeGoogle(link.refreshToken).catch(() => {})
}

function linkOf(dealerId: string, row: Row | null): GoogleLink | null {
  if (!row?.busyUrlEnc) return null
  try {
    return unpackGoogle(decrypt(row.busyUrlEnc, dealerId))
  } catch {
    return null // unreadable (a changed key): the owner connects again
  }
}

export const googleLink = async (dealerId: string): Promise<GoogleLink | null> => linkOf(dealerId, await settingsRow(dealerId))
export const saveGoogleLink = (dealerId: string, link: GoogleLink) => patch(dealerId, { busyUrlEnc: encrypt(packGoogle(link), dealerId) })

/** Connects the Google account the owner picked: reads when it is busy, and makes the calendar their bookings go to. */
export async function connectGoogle(dealerId: string, account: { refreshToken: string; accessToken: string; email: string; name: string }, now = Date.now()): Promise<void> {
  const before = await googleLink(dealerId)
  const busy = joinSpans(await googleBusy(account.accessToken, now - DAY, now + BUSY_WINDOW)).map(([a, b]): [number, number] => [a, b])
  // The same account again keeps its calendar. Another account gets its own, and the old one is cleared below.
  const same = before !== null && before.email !== "" && before.email === account.email
  const calendarId = same ? before.calendarId : await createBookingsCalendar(account.accessToken, account.name)
  const link: GoogleLink = { refreshToken: account.refreshToken, email: account.email, calendarId, name: account.name }
  await patch(dealerId, { busyUrlEnc: encrypt(packGoogle(link), dealerId), busy, busyCheckedAt: new Date(now), busyError: null })
  const config = googleCalendarConfig()
  if (!before || same || !config) return
  await googleAccess(config, before.refreshToken).then((access) => deleteBookingsCalendar(access, before.calendarId)).catch(() => {})
  if (before.email) await revokeGoogle(before.refreshToken).catch(() => {})
}

async function readGoogleBusy(link: GoogleLink, from: number, to: number): Promise<BusyResult> {
  const config = googleCalendarConfig()
  if (!config) return { ok: false, error: "Google Calendar is not available right now." }
  try {
    return { ok: true, busy: joinSpans(await googleBusy(await googleAccess(config, link.refreshToken), from, to)).map(([a, b]) => [a, b]) }
  } catch (e) {
    return { ok: false, error: accessEnded(e) ? "Google ended the connection. Connect your Google Calendar again." : "We could not reach Google Calendar. We will try again shortly." }
  }
}

/** The owner's busy times, read again when older than `maxAge`. When that fails the last good times are used. */
async function linkedBusy(dealerId: string, row: Row | null, maxAge: number, now: number): Promise<Span[]> {
  if (!row?.busyUrlEnc) return []
  const age = now - (row.busyCheckedAt?.getTime() ?? 0)
  if (age < (row.busyError ? Math.max(RETRY_AFTER, maxAge) : maxAge)) return row.busy
  let read: BusyResult
  try {
    const kept = decrypt(row.busyUrlEnc, dealerId)
    const link = unpackGoogle(kept)
    read = await (link ? readGoogleBusy(link, now - DAY, now + BUSY_WINDOW) : fetchBusy(kept, now - DAY, now + BUSY_WINDOW))
  } catch {
    read = { ok: false, error: "Connect your calendar again." }
  }
  if (!read.ok) {
    await patch(dealerId, { busyCheckedAt: new Date(now), busyError: read.error })
    return row.busy
  }
  await patch(dealerId, { busy: read.busy, busyCheckedAt: new Date(now), busyError: null })
  return read.busy
}

/** Reads the linked calendar now. */
export async function syncCalendar(dealerId: string): Promise<LinkedCalendar> {
  await linkedBusy(dealerId, await settingsRow(dealerId), 0, Date.now())
  return linkedCalendar(dealerId)
}

/** The busy times last read from the owner's own calendar, for their calendar page. */
export const knownBusy = async (dealerId: string): Promise<Span[]> => (await settingsRow(dealerId))?.busy ?? []

// ---------- free times ----------

/** Bookings and blocked time that touch the given period, earliest first. */
export function activeAppointments(db: ScopedDb, from: Date, to: Date) {
  return db.appointments.select(and(eq(appointments.isActive, true), lt(appointments.startsAt, to), gt(appointments.busyUntil, from)), { orderBy: [asc(appointments.startsAt)] })
}

type Professional = { id: string; businessHours?: unknown }

async function slotInput(dealer: Professional, minutes: number, maxAge: number, now: number): Promise<SlotInput> {
  const row = await settingsRow(dealer.id)
  const rules = readBookingRules(row?.rules)
  const [taken, own] = await Promise.all([
    activeAppointments(scopedDb(dealer.id), new Date(now), new Date(now + BUSY_WINDOW)),
    linkedBusy(dealer.id, row, maxAge, now),
  ])
  const travel = rules.travelMinutes * MINUTE
  // Something in the owner's own calendar needs the same time to get away from as a visit does.
  const busy = joinSpans([...taken.map((a) => [a.startsAt.getTime(), a.busyUntil.getTime()] as const), ...own.map(([from, to]) => [from, to + travel] as const)])
  return { hours: dealer.businessHours as BusinessHours | null | undefined, rules, busy, minutes, now }
}

/** The days and start times a customer can pick for a visit of this length. */
export async function freeDays(dealer: Professional, minutes: number, now = Date.now()): Promise<DaySlots[]> {
  return bookableDays(await slotInput(dealer, minutes, 10 * MINUTE, now))
}

export type Visit = { startsAt: Date; endsAt: Date; busyUntil: Date }

/** The visit a customer asked for, or null when that time is not free. */
export async function checkVisit(dealer: Professional, start: number, minutes: number, now = Date.now()): Promise<Visit | null> {
  const input = await slotInput(dealer, minutes, 2 * MINUTE, now)
  return isBookable(start, input) ? visitFrom(start, minutes, input.rules) : null
}

const visitFrom = (start: number, minutes: number, rules: BookingRules): Visit => ({
  startsAt: new Date(start),
  endsAt: new Date(start + minutes * MINUTE),
  busyUntil: new Date(start + (minutes + rules.travelMinutes) * MINUTE),
})

// ---------- holding time ----------

export const TIME_TAKEN = "That time was just taken. Please pick another."
/** Thrown inside a transaction when the time is gone. It rolls everything back. */
export class TimeTaken extends Error {
  constructor() {
    super(TIME_TAKEN)
  }
}
/** The database refused two bookings for the same time (appointments_no_overlap_ex). */
export const isTimeTaken = (e: unknown) => e instanceof TimeTaken || pgCode(e) === "23P01"
/** Two bookings for the same time waited on each other, so the database stopped this one. Trying again settles it. */
export const isDeadlock = (e: unknown) => pgCode(e) === "40P01"

const overlaps = (v: Visit) => and(eq(appointments.isActive, true), lt(appointments.startsAt, v.busyUntil), gt(appointments.busyUntil, v.startsAt))

/** Holds the time for an order, on the caller's transaction. */
export async function holdTime(db: ScopedDb, orderId: string, visit: Visit): Promise<void> {
  // Another booking is refused by the database itself; blocked time is looked for here, because blocked time may overlap bookings.
  if ((await db.appointments.count(and(overlaps(visit), isNull(appointments.orderId)))) > 0) throw new TimeTaken()
  await db.appointments.insert({ orderId, ...visit })
}

/** Frees the time of a cancelled order, on the caller's transaction. */
export async function freeTime(db: ScopedDb, orderId: string): Promise<void> {
  await db.appointments.update({ isActive: false, sequence: sql`${appointments.sequence} + 1` as unknown as number, updatedAt: new Date() }, eq(appointments.orderId, orderId))
}

export async function appointmentOf(dealerId: string, orderId: string): Promise<Appointment | null> {
  const [row] = await scopedDb(dealerId).appointments.select(eq(appointments.orderId, orderId), { limit: 1 })
  return row ?? null
}

/**
 * Moves a booking to another time the owner chose. They may pick any future time, also outside working hours, but never one that
 * another booking holds.
 */
export async function moveVisit(dealerId: string, orderId: string, start: number, now = Date.now()): Promise<{ ok: true; visit: Visit } | { ok: false; error: string }> {
  if (start <= now) return { ok: false, error: "Pick a time in the future." }
  if (start > now + 365 * DAY) return { ok: false, error: "Pick a time within a year." }
  const current = await appointmentOf(dealerId, orderId)
  if (!current?.isActive) return { ok: false, error: "This booking has no time to change." }
  const visit = visitFrom(start, Math.round((current.endsAt.getTime() - current.startsAt.getTime()) / MINUTE), await bookingRules(dealerId))
  const db = scopedDb(dealerId)
  if ((await db.appointments.count(and(overlaps(visit), ne(appointments.id, current.id), isNull(appointments.orderId)))) > 0) return { ok: false, error: "You have blocked that time. Pick another, or remove the block first." }
  try {
    const moved = await db.appointments
      .update({ ...visit, sequence: sql`${appointments.sequence} + 1` as unknown as number, updatedAt: new Date(now) }, and(eq(appointments.id, current.id), eq(appointments.isActive, true))!)
      .returning({ id: appointments.id })
    return moved.length === 1 ? { ok: true, visit } : { ok: false, error: "This booking has no time to change." }
  } catch (e) {
    if (isTimeTaken(e)) return { ok: false, error: "You have another booking at that time. Pick another." }
    if (isDeadlock(e)) return { ok: false, error: "Someone was booking at the same moment. Please try again." }
    throw e
  }
}

/** Keeps customers from booking a period. Bookings already made in it stay. */
export async function blockTime(dealerId: string, from: number, to: number, note: string, now = Date.now()): Promise<{ ok: true; bookings: number } | { ok: false; error: string }> {
  if (to <= from) return { ok: false, error: "The end must be after the start." }
  if (to <= now) return { ok: false, error: "Pick a time in the future." }
  if (to - from > 120 * DAY) return { ok: false, error: "Block at most 120 days at a time." }
  const db = scopedDb(dealerId)
  const span = { startsAt: new Date(from), endsAt: new Date(to), busyUntil: new Date(to) }
  if ((await db.appointments.count(and(isNull(appointments.orderId), gt(appointments.endsAt, new Date(now))))) >= 200) return { ok: false, error: "You have too many blocked times. Remove some first." }
  await db.appointments.insert({ orderId: null, ...span, note })
  return { ok: true, bookings: (await db.appointments.select(overlaps(span))).filter((a) => a.orderId).length }
}

export async function unblockTime(dealerId: string, id: string): Promise<void> {
  await scopedDb(dealerId).appointments.delete(and(eq(appointments.id, id), isNull(appointments.orderId))!)
}

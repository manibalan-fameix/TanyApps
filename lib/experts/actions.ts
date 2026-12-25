"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { eq } from "drizzle-orm"

import { audit } from "../core/audit"
import { industrySession } from "../core/guards"
import { rateLimit } from "../core/rate-limit"
import { orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { syncBookings, syncBookingsSoon } from "./google-sync"
import { bookingRulesSchema } from "./settings"
import { istMidnight, istMoment } from "./slots"
import { blockTime, connectCalendar, disconnectCalendar, moveVisit, newFeedToken, saveBookingRules, syncCalendar, unblockTime } from "./store"

type Result = { ok: true } | { ok: false; error: string }
const denied = { ok: false as const, error: "Please sign in again." }
const ownerOnly = { ok: false as const, error: "Only the owner can change this." }
const tooMany = { ok: false as const, error: "Too many tries. Please wait a few minutes." }

/** The signed-in professional. The business comes from the session, never from the request. */
const session = () => industrySession("experts")

function refresh() {
  for (const p of ["/calendar", "/settings/calendar", "/orders", "/dashboard"]) revalidatePath(p)
}

/** An owner's change to a setting: signed in, an owner, then the change. */
async function asOwner(change: (dealerId: string) => Promise<Result | void>): Promise<Result> {
  const s = await session()
  if (!s) return denied
  if (!s.owner) return ownerOnly
  const res = await change(s.dealer.id)
  refresh()
  return res ?? { ok: true }
}

export async function saveRules(input: unknown): Promise<Result> {
  const parsed = bookingRulesSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  return asOwner((id) => saveBookingRules(id, parsed.data))
}

/** Makes the private calendar link, or replaces it: the old one stops working at once. */
export async function makeCalendarLink(): Promise<Result> {
  return asOwner(async (id) => {
    if (!(await rateLimit(`calendar-link:${id}`, 10, 60 * 60_000))) return tooMany
    await newFeedToken(id)
  })
}

export async function linkCalendar(address: string): Promise<Result> {
  if (typeof address !== "string" || address.length > 2000) return { ok: false, error: "Paste the secret calendar address." }
  return asOwner(async (id) => ((await rateLimit(`calendar-connect:${id}`, 20, 60 * 60_000)) ? connectCalendar(id, address) : tooMany))
}

export const unlinkCalendar = async (): Promise<Result> => asOwner((id) => disconnectCalendar(id))

export async function syncLinkedCalendar(): Promise<Result> {
  const s = await session()
  if (!s) return denied
  if (!(await rateLimit(`calendar-sync:${s.dealer.id}`, 20, 10 * 60_000))) return tooMany
  const now = await syncCalendar(s.dealer.id)
  let sent = true
  if (now.google && !now.error) await syncBookings(s.dealer.id).catch(() => void (sent = false))
  refresh()
  if (!sent) return { ok: false, error: "We could not send your bookings to Google. Please try again." }
  return now.error ? { ok: false, error: now.error } : { ok: true }
}

const blockSchema = z.object({ date: z.string(), endDate: z.string().default(""), allDay: z.boolean().default(false), start: z.string().default(""), end: z.string().default(""), note: z.string().trim().max(100, "Keep the note under 100 characters.").default("") })

/** Keeps customers from booking a time, or whole days. Says how many bookings already stand in it, because those stay. */
export async function blockCalendarTime(input: unknown): Promise<{ ok: true; bookings: number } | { ok: false; error: string }> {
  const s = await session()
  if (!s) return denied
  const parsed = blockSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { date, allDay, start, end, note } = parsed.data
  const endDate = parsed.data.endDate || date
  const first = istMoment(date, allDay ? "00:00" : start)
  const last = allDay ? istMoment(endDate, "00:00") : istMoment(date, end)
  if (first === null) return { ok: false, error: allDay ? "Pick a date." : "Pick a date and a start time." }
  if (last === null) return { ok: false, error: allDay ? "Pick the last day." : "Pick an end time." }
  const res = await blockTime(s.dealer.id, allDay ? istMidnight(date) : first, allDay ? last + 86_400_000 : last, note)
  if (res.ok) {
    syncBookingsSoon(s.dealer.id)
    refresh()
  }
  return res
}

export async function unblockCalendarTime(id: string): Promise<Result> {
  const s = await session()
  if (!s) return denied
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "That block no longer exists." }
  await unblockTime(s.dealer.id, id)
  syncBookingsSoon(s.dealer.id)
  refresh()
  return { ok: true }
}

/** Moves a booking to another time. The customer's booking page shows the new time; the owner tells them. */
export async function rescheduleBooking(orderId: string, date: string, time: string): Promise<Result> {
  const s = await session()
  if (!s) return denied
  if (!z.string().uuid().safeParse(orderId).success) return { ok: false, error: "Booking not found." }
  const at = istMoment(String(date), String(time))
  if (at === null) return { ok: false, error: "Pick a date and time." }
  const db = scopedDb(s.dealer.id)
  const [order] = await db.orders.select(eq(orders.id, orderId), { limit: 1 })
  if (!order || order.fulfilment !== "visit") return { ok: false, error: "Booking not found." }
  if (!["new", "confirmed"].includes(order.status)) return { ok: false, error: "Only a booking that has not started can be moved." }
  const moved = await moveVisit(s.dealer.id, orderId, at)
  if (!moved.ok) return moved
  syncBookingsSoon(s.dealer.id)
  await audit(db, { actorType: "user", actorId: s.userId, action: "booking.rescheduled", entity: "order", entityId: orderId, diff: { startsAt: moved.visit.startsAt.toISOString() } })
  refresh()
  revalidatePath(`/orders/${orderId}`)
  return { ok: true }
}

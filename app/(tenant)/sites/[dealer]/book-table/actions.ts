"use server"

import { z } from "zod"

import { billingState } from "@/lib/billing/state"
import { tenantContext } from "@/lib/core/guards"
import { rateLimit } from "@/lib/core/rate-limit"
import { MAX_JOINED } from "@/lib/tables/settings"
import type { Board } from "@/lib/tables/plan"
import { bookTable, cancelByGuest, loadBoard, tablesFreeNow } from "@/lib/tables/store"

type Fail = { ok: false; error: string; field?: string; /** The table or time must be picked again. */ retry?: true }

const context = () => tenantContext("restaurants")
const unavailable: Fail = { ok: false, error: "This restaurant is not taking bookings right now." }
const tooMany: Fail = { ok: false, error: "Too many tries. Please wait a few minutes." }

/** The seating plan as it is now: tables and when they are taken, never by whom. */
export async function getTableBoard(): Promise<{ ok: true; board: Board } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`table-board:${ctx.dealer.id}:${ctx.ip}`, 120, 10 * 60_000))) return tooMany
  return { ok: true, board: await loadBoard(ctx.dealer) }
}

/** How many tables are free right now, or null when the restaurant does not show it. Guests in one restaurant share an address, so the limit is wide. */
export async function getTablesFree(): Promise<{ free: number | null }> {
  const ctx = await context()
  if (!ctx || !billingState(ctx.dealer).hasAccess) return { free: null }
  if (!(await rateLimit(`tables-free:${ctx.dealer.id}:${ctx.ip}`, 600, 10 * 60_000))) return { free: null }
  return { free: await tablesFreeNow(ctx.dealer) }
}

const bookingSchema = z.object({
  start: z.number().int().positive(),
  guests: z.number().int().min(1).max(50),
  tableIds: z.array(z.string().uuid()).min(1, "Pick a table.").max(MAX_JOINED),
  name: z.string().trim().min(2, "Enter your name.").max(60, "Keep the name under 60 characters."),
  phone: z.string().trim().regex(/^(?:\+91|91|0)?[\s-]*[6-9](?:[\s-]*\d){9}$/, "Enter a valid 10-digit mobile number."),
  note: z.string().trim().max(300, "Keep the note under 300 characters.").default(""),
})

/** Books the tables a guest picked. Two guests can never get the same one: the database refuses the second. */
export async function bookTables(input: unknown): Promise<{ ok: true; code: string } | Fail> {
  const ctx = await context()
  if (!ctx || !billingState(ctx.dealer).hasAccess) return unavailable
  if (!(await rateLimit(`table-booking:${ctx.dealer.id}:${ctx.ip}`, 10, 60 * 60_000))) return tooMany
  const parsed = bookingSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") }
  }
  const { start, guests, tableIds, name, phone, note } = parsed.data
  try {
    const res = await bookTable(ctx.dealer, { start, guests, tableIds }, { name, phone, note })
    return res.ok ? { ok: true, code: res.code } : res
  } catch {
    console.error("table booking failed")
    return { ok: false, error: "Something went wrong. Please try again." }
  }
}

/** A guest gives up their booking, which frees the table. The booking code is the key, as it is for the ticket page. */
export async function cancelTableBooking(code: string): Promise<{ ok: true } | Fail> {
  const ctx = await context()
  if (!ctx) return unavailable
  if (!(await rateLimit(`table-cancel:${ctx.ip}`, 20, 10 * 60_000))) return tooMany
  if (typeof code !== "string" || !/^[A-Za-z0-9]{6}$/.test(code)) return { ok: false, error: "Booking not found." }
  return (await cancelByGuest(ctx.dealer.id, code.toUpperCase())) ? { ok: true } : { ok: false, error: "This booking can no longer be cancelled here. Please call the restaurant." }
}

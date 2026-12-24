// Renting clothes and jewellery (TanyRetail). A product the shop rents out carries `details.rental`: how many days one rental
// lasts and the refundable deposit. It keeps its own price, which is the rent for those days. The shop's home has a Buy tab and a
// Rent tab, and an order is either one or the other. Plain data and pure helpers, safe in server and client code.
import { z } from "zod"

/** Days one rental may last, from pickup to return. */
export const MAX_RENTAL_DAYS = 30
/** How far ahead a customer may book a rental, in days. */
export const RENT_AHEAD_DAYS = 180
/** Days a piece rests after it comes back (cleaning, small repairs) before anyone else may have it. */
export const CLEANING_DAYS = 1

export const rentalSchema = z.object({
  /** Days from pickup to return, both counted: 3 means picked up on the 10th and returned on the 12th. */
  days: z.number().int("Use whole days.").min(1, "A rental lasts at least one day.").max(MAX_RENTAL_DAYS, `A rental lasts at most ${MAX_RENTAL_DAYS} days.`).default(3),
  /** Refundable deposit for one piece, whole rupees. Paid with the rent and given back once the piece is returned. */
  deposit: z.number().int("Use whole rupees.").min(0, "The deposit cannot be negative.").max(1_000_000).default(0),
})
export type RentalTerms = z.infer<typeof rentalSchema>

/** The rental terms of a product, or null when it is for sale. */
export function readRental(stored: unknown): RentalTerms | null {
  if (!stored || typeof stored !== "object") return null
  const parsed = rentalSchema.safeParse(stored)
  return parsed.success ? parsed.data : null
}

export const isRental = (item: { details?: { rental?: unknown } | null }): boolean => readRental(item.details?.rental) !== null

/** Which home of a renting shop: things to buy (/) or pieces to rent (/rent). */
export type ShopMode = "buy" | "rent"

/** Whether a shop rents anything out, so its home shows the Buy and Rent tabs. */
export const rentsOut = (items: { details?: { rental?: unknown } | null }[]): boolean => items.some(isRental)

// ---------- dates ----------
// Rental dates are calendar days in India, written YYYY-MM-DD. Arithmetic is done on UTC midnights, which never shift a day.

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const addDays = (day: string, n: number): string => fromMs(toMs(day) + n * DAY_MS)
export const daysBetween = (from: string, to: string): number => Math.round((toMs(to) - toMs(from)) / DAY_MS)
export const validDay = (day: string): boolean => DAY_RE.test(day) && fromMs(toMs(day)) === day

/** Today in India, YYYY-MM-DD. */
export function indiaToday(now = Date.now()): string {
  return fromMs(now + 330 * 60_000)
}

/** The last day the customer has the piece: the return day. */
export const returnDay = (from: string, terms: RentalTerms): string => addDays(from, terms.days - 1)

/** The first day after the return and the cleaning when the piece may go out again. Busy days run from pickup up to, not including, this. */
export const freeAgain = (from: string, terms: RentalTerms): string => addDays(returnDay(from, terms), 1 + CLEANING_DAYS)

/** Why a pickup day cannot be booked, or null when it can. */
export function pickupProblem(from: string, now = Date.now()): string | null {
  if (!validDay(from)) return "Pick a pickup date."
  const today = indiaToday(now)
  if (from < today) return "Pick a pickup date from today on."
  if (daysBetween(today, from) > RENT_AHEAD_DAYS) return `You can book up to ${RENT_AHEAD_DAYS} days ahead.`
  return null
}

/** A booked stretch of one piece: busy from `from` up to, not including, `until`. */
export type BusyRange = { from: string; until: string; qty: number }

/**
 * Whether `want` more pieces are free for a rental that is busy from `from` to `until`, when the shop has `pieces` of the product
 * and these stretches are already booked. Counts the busiest single day, so two rentals that never meet do not add up.
 */
export function piecesFree(pieces: number, booked: BusyRange[], from: string, until: string, want: number): boolean {
  const overlapping = booked.filter((b) => b.from < until && from < b.until)
  let peak = 0
  for (let day = from; day < until; day = addDays(day, 1)) {
    const used = overlapping.reduce((n, b) => (b.from <= day && day < b.until ? n + b.qty : n), 0)
    if (used > peak) peak = used
  }
  return peak + want <= pieces
}

/** Pieces of a rental product: its stock count when the shop keeps one, else one. */
export const rentalPieces = (stock: number | null | undefined): number => (typeof stock === "number" && stock > 0 ? stock : 1)

/**
 * The pickup days that are fully booked in the coming months, for the date picker. A day is shown taken when a rental of `terms`
 * starting on it would not fit.
 */
export function takenPickupDays(pieces: number, booked: BusyRange[], terms: RentalTerms, now = Date.now(), ahead = RENT_AHEAD_DAYS): string[] {
  const today = indiaToday(now)
  const out: string[] = []
  if (booked.length === 0) return out
  for (let i = 0; i <= ahead; i++) {
    const from = addDays(today, i)
    if (!piecesFree(pieces, booked, from, freeAgain(from, terms), 1)) out.push(from)
  }
  return out
}

/** "Sat 14 Feb" for a YYYY-MM-DD day. */
export function dayLabel(day: string): string {
  return new Date(toMs(day)).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
}

/** "3 days" or "1 day". */
export const daysLabel = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/** What the shop keeps on a rental order: the stretch the customer has the pieces, the deposit, and how the rental went. */
export type OrderRental = {
  /** First pickup day of any piece in the order. */
  from: string
  /** Last return day of any piece in the order. */
  to: string
  deposit: number
  returnedAt?: string | null
  depositRefundedAt?: string | null
}

export function readOrderRental(stored: unknown): OrderRental | null {
  if (!stored || typeof stored !== "object") return null
  const r = stored as Partial<OrderRental>
  return typeof r.from === "string" && typeof r.to === "string" ? { from: r.from, to: r.to, deposit: Number(r.deposit) || 0, returnedAt: r.returnedAt ?? null, depositRefundedAt: r.depositRefundedAt ?? null } : null
}

// ---------- one rental order ----------

export type RentalLine = { itemId: string; qty: number; rentFrom: string | null }
export type RentalRow = { itemId: string; qty: number; startsOn: string; returnOn: string; freeFrom: string }

/**
 * Checks the lines of an order against what each product is (for sale or for rent) and works out a rental order's days and
 * deposit. Null for an ordinary sale. An order never mixes the two: the shop's Buy and Rent tabs each place their own.
 */
export function planRental(
  lines: RentalLine[],
  items: { id: string; name: string; details?: { rental?: unknown } | null }[],
  now = Date.now(),
): { ok: true; rental: null } | { ok: true; rental: { rows: RentalRow[]; deposit: number; from: string; to: string } } | { ok: false; error: string; field?: string } {
  const byId = new Map(items.map((i) => [i.id, i]))
  const terms = lines.map((l) => readRental(byId.get(l.itemId)?.details?.rental))
  const rented = terms.filter(Boolean).length
  if (rented === 0) {
    if (lines.some((l) => l.rentFrom)) return { ok: false, error: "A piece in your bag is no longer for rent. Please add it again." }
    return { ok: true, rental: null }
  }
  if (rented !== lines.length) return { ok: false, error: "Rent and buy in separate orders. Remove one kind from your bag." }
  // The same piece on two pickup days is two rows; the same piece and day twice is one row with both counted.
  const merged = new Map<string, RentalRow>()
  let deposit = 0
  for (const [i, l] of lines.entries()) {
    const t = terms[i]!
    const name = byId.get(l.itemId)?.name ?? "this piece"
    if (!l.rentFrom) return { ok: false, error: `Pick a pickup date for ${name}.`, field: "rentFrom" }
    const problem = pickupProblem(l.rentFrom, now)
    if (problem) return { ok: false, error: `${name}: ${problem}`, field: "rentFrom" }
    deposit += t.deposit * l.qty
    const key = `${l.itemId}:${l.rentFrom}`
    const was = merged.get(key)
    if (was) was.qty += l.qty
    else merged.set(key, { itemId: l.itemId, qty: l.qty, startsOn: l.rentFrom, returnOn: returnDay(l.rentFrom, t), freeFrom: freeAgain(l.rentFrom, t) })
  }
  const rows = [...merged.values()]
  return { ok: true, rental: { rows, deposit, from: rows.map((r) => r.startsOn).sort()[0], to: rows.map((r) => r.returnOn).sort().at(-1)! } }
}

/** The refundable deposit on a bag of rented pieces, for the cart and checkout screens. The server works it out again. */
export const bagDeposit = (lines: { itemId: string; qty: number; rentFrom?: string | null }[], rentalOf: (itemId: string) => unknown): number =>
  lines.reduce((n, l) => (l.rentFrom ? n + (readRental(rentalOf(l.itemId))?.deposit ?? 0) * l.qty : n), 0)

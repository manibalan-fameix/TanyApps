// An advance (TanyExpert): part of a booking paid online to hold the date, the rest paid on the day. A service carries
// `details.advance`, a fixed amount or a percent of its price. Plain data and pure helpers, safe in server and client code.
import { z } from "zod"

export const advanceSchema = z.object({
  kind: z.enum(["fixed", "percent"]).default("fixed"),
  /** Whole rupees for one of the service (fixed), or percent of its price (percent). */
  value: z.number().int("Use a whole number.").min(1, "Enter the advance.").max(1_000_000),
}).refine((a) => a.kind !== "percent" || a.value <= 100, { message: "A percent advance is at most 100.", path: ["value"] })
export type Advance = z.infer<typeof advanceSchema>

export function readAdvance(stored: unknown): Advance | null {
  if (!stored || typeof stored !== "object") return null
  const parsed = advanceSchema.safeParse(stored)
  if (!parsed.success) return null
  return parsed.data.kind === "percent" && parsed.data.value > 100 ? null : parsed.data
}

/** The advance on one line: `qty` of a service at `price`, never more than the line costs. */
export function lineAdvance(advance: Advance | null, price: number, qty: number): number {
  if (!advance) return 0
  const one = advance.kind === "fixed" ? advance.value : Math.round((price * advance.value) / 100)
  return Math.max(0, Math.min(price, one)) * qty
}

/**
 * What a booking asks to be paid online now. With advances set on its services it is their sum, never more than the total; a
 * booking with none pays the total, as before. Coupons and the visit charge are settled with the balance on the day.
 */
export function advanceDue(lines: { advance: Advance | null; price: number; qty: number }[], total: number): number {
  const sum = lines.reduce((n, l) => n + lineAdvance(l.advance, l.price, l.qty), 0)
  return sum > 0 ? Math.min(sum, total) : 0
}

/** What a paid order brought in online: the advance when it had one, otherwise its total. Refunds give back exactly this. */
export const paidOnline = (order: { total: number; advance?: number | null }): number => (order.advance && order.advance > 0 ? Math.min(order.advance, order.total) : order.total)

/** What is still owed on the day after an advance. Zero once the owner marks it received. */
export const balanceDue = (order: { total: number; advance?: number | null; paymentStatus: string; balancePaidAt?: Date | null }): number =>
  order.advance && order.advance > 0 && order.paymentStatus === "paid" && !order.balancePaidAt ? Math.max(0, order.total - order.advance) : 0

/** "₹5,000" or "30%" for the admin and the cards. */
export const advanceLabel = (a: Advance) => (a.kind === "percent" ? `${a.value}%` : `₹${a.value.toLocaleString("en-IN")}`)

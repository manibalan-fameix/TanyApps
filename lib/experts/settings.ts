import { z } from "zod"

export const SLOT_STEPS = [15, 30, 60] as const
export const MAX_SERVICE_MINUTES = 720
/** A service whose owner never said how long it takes. */
export const DEFAULT_SERVICE_MINUTES = 60

/** How a professional takes bookings. Stored on expert_settings.rules. */
export const bookingRulesSchema = z.object({
  /** Minutes between the start times a customer can pick. */
  slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  /** Free time kept after every visit, to reach the next one. */
  travelMinutes: z.number().int().min(0, "Travel time cannot be negative.").max(240, "Keep the travel time under 4 hours.").default(30),
  /** The soonest a customer can book from now. */
  noticeHours: z.number().int().min(0, "Notice cannot be negative.").max(168, "Keep the notice under 7 days.").default(2),
  /** How many days ahead customers can book. */
  daysAhead: z.number().int().min(1, "Open at least 1 day.").max(90, "Open at most 90 days ahead.").default(30),
  /** A booking for a free time is confirmed at once. Off: it waits for the owner. */
  autoConfirm: z.boolean().default(true),
})
export type BookingRules = z.infer<typeof bookingRulesSchema>

/** Damaged or unknown stored values fall back to the defaults. */
export function readBookingRules(stored: unknown): BookingRules {
  const parsed = bookingRulesSchema.safeParse(stored ?? {})
  return parsed.success ? parsed.data : bookingRulesSchema.parse({})
}

/** How long the chosen services take together. Two of the same service take twice as long. */
export function visitMinutes(lines: { itemId: string; qty: number }[], minutesOf: ReadonlyMap<string, number | null | undefined>): number {
  return lines.reduce((sum, l) => sum + (minutesOf.get(l.itemId) || DEFAULT_SERVICE_MINUTES) * l.qty, 0)
}

/** "45 min", "1 hr", "1 hr 30 min". */
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ") || "0 min"
}

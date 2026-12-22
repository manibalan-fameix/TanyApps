import { z } from "zod"

export const TABLE_SLOT_STEPS = [15, 30, 60] as const
/** The most tables one booking can join together. */
export const MAX_JOINED = 4

/** How a restaurant takes table bookings. Stored on dealers.order_settings.tables. */
export const tableRulesSchema = z.object({
  /** Off: the Book table page says to call instead. */
  enabled: z.boolean().default(true),
  /** Guests see how many tables are free right now. Only right while staff mark walk-ins on Live tables. */
  showFree: z.boolean().default(true),
  /** How long a table is kept for one booking. */
  sittingMinutes: z.number().int().min(30, "Keep a table for at least 30 minutes.").max(360, "Keep a table for at most 6 hours.").default(90),
  /** Minutes between the times a guest can pick. */
  slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  /** The soonest a guest can book from now. */
  noticeMinutes: z.number().int().min(0).max(2880, "Keep the notice under 2 days.").default(30),
  daysAhead: z.number().int().min(1, "Open at least 1 day.").max(60, "Open at most 60 days ahead.").default(14),
  /** Larger groups are asked to call. */
  maxGuests: z.number().int().min(1, "Allow at least 1 guest.").max(50, "Allow at most 50 guests.").default(10),
  /** Two guests are not offered a table for eight. */
  keepLarge: z.boolean().default(true),
  /** A booking is confirmed at once. Off: it waits for the restaurant. The table is held either way. */
  autoConfirm: z.boolean().default(true),
})
export type TableRules = z.infer<typeof tableRulesSchema>

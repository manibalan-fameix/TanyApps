import { sql } from "drizzle-orm"
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"
import { orders } from "./restaurant.ts"

/** TanyExpert: how a professional takes bookings, and the calendars linked to theirs. One row per business, created when first changed. */
export const expertSettings = pgTable("expert_settings", {
  dealerId: uuid("dealer_id").primaryKey().references(() => dealers.id, { onDelete: "cascade" }),
  /** Booking rules (lib/experts/settings.ts): minutes between start times, travel gap, notice, how far ahead, automatic confirmation. */
  rules: jsonb("rules").$type<Record<string, unknown>>().notNull().default({}),
  /** The private calendar link the owner adds to Google or Apple Calendar: its hash, to check a request, and the encrypted link itself, to show again. */
  feedTokenHash: text("feed_token_hash").unique(),
  feedTokenEnc: text("feed_token_enc"),
  /** The owner's own calendar, read to find when they are busy: a secret address, or a Google connection (lib/experts/google.ts). Encrypted: either one opens the calendar. */
  busyUrlEnc: text("busy_url_enc"),
  /** When that calendar is busy, as [start, end] pairs in epoch milliseconds. Times only: titles, places and guests are never kept. */
  busy: jsonb("busy").$type<[number, number][]>().notNull().default([]),
  busyCheckedAt: timestamp("busy_checked_at", { withTimezone: true }),
  /** Why the last read failed, for the owner. The last good times stay in use. */
  busyError: text("busy_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Time on a professional's calendar: a customer's booking (with its order), or time the owner blocked (no order).
 * Two active bookings of one business can never overlap: the migration adds an exclusion constraint, appointments_no_overlap_ex,
 * which drizzle cannot describe here.
 */
export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** Null for blocked time. */
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** The end plus the travel gap: nothing else may start before this. */
    busyUntil: timestamp("busy_until", { withTimezone: true }).notNull(),
    /** The owner's own reason for blocked time. Sealed. */
    note: text("note").notNull().default(""),
    /** False once the order is cancelled or expires, which frees the time. */
    isActive: boolean("is_active").notNull().default(true),
    /** Raised on every change, so calendar apps take the newer version. */
    sequence: integer("sequence").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("appointments_order_uq").on(t.orderId),
    index("appointments_dealer_start_idx").on(t.dealerId, t.startsAt),
    check("appointments_range_ck", sql`${t.endsAt} > ${t.startsAt} and ${t.busyUntil} >= ${t.endsAt}`),
  ],
)

import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"

export const notificationChannel = pgEnum("notification_channel", ["whatsapp", "sms", "push", "email", "wa_link"])
/** link_ready: a wa.me link was prepared for a person to tap; nothing is sent by us. */
/** unknown: the send may or may not have reached the provider (timeout, crash). It is never retried automatically. */
export const notificationStatus = pgEnum("notification_status", ["pending", "sending", "sent", "failed", "link_ready", "skipped", "unknown"])
export const recipientType = pgEnum("recipient_type", ["customer", "driver", "operator", "staff"])

/**
 * The outbox: every message the platform means to send, written in the same transaction as the thing that caused it, then
 * delivered by a worker with retries. The recipient's number or address is encrypted (`recipient_enc`); `recipient_hash` is a
 * keyed hash for lookups and for matching opt-ins, so nothing here is readable in a database dump.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** What happened, e.g. booking_confirmed. */
    event: text("event").notNull(),
    recipientType: recipientType("recipient_type").notNull(),
    /** The customer / driver / staff row this is for, when there is one. */
    recipientId: uuid("recipient_id"),
    /** AES-256-GCM (lib/crypto). A phone number or email address. */
    recipientEnc: text("recipient_enc").notNull(),
    recipientHash: text("recipient_hash").notNull(),
    channel: notificationChannel("channel").notNull(),
    template: text("template").notNull(),
    /** Template variables and, for wa_link, the message text. Never put a phone number or address here. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: notificationStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    /** The provider's message id once sent. */
    providerRef: text("provider_ref"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** One message per business per key (order:<id>:<update>). Null for notifications that need no such rule. */
    dedupeKey: text("dedupe_key"),
    /** When a sender took this row. A row left "sending" too long becomes "unknown". */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /** After this the message is out of date and is not sent. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    /** WhatsApp's message id can contain the recipient's number, so it is sealed here (not in provider_ref), with a keyed hash to match delivery receipts. */
    providerRefEnc: text("provider_ref_enc"),
    providerRefHash: text("provider_ref_hash"),
    /** The provider's delivery receipts: sent | delivered | read | failed. */
    deliveryStatus: text("delivery_status"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** The provider's numeric error code. */
    errorCode: integer("error_code"),
  },
  (t) => [
    index("notifications_dealer_created_idx").on(t.dealerId, t.createdAt),
    uniqueIndex("notifications_dedupe_uq").on(t.dealerId, t.dedupeKey),
    index("notifications_provider_ref_idx").on(t.providerRefHash),
    // The sender's work queue: what is due, oldest first.
    index("notifications_due_idx").on(t.status, t.nextAttemptAt),
  ],
)

/** Who agreed to hear from us on which channel. Messages go only to recipients with an opt-in (enforced by the sender in Phase 4). */
export const notificationOptins = pgTable(
  "notification_optins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    recipientHash: text("recipient_hash").notNull(),
    channel: notificationChannel("channel").notNull(),
    consentedAt: timestamp("consented_at", { withTimezone: true }).notNull().defaultNow(),
    /** Where consent was given: booking_form, login, driver_invite... */
    source: text("source").notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** WhatsApp only: the customer also asked for offers, which marketing templates need. Cleared by STOP with the rest. */
    offersAt: timestamp("offers_at", { withTimezone: true }),
    /** WhatsApp only: the number, encrypted under this business's key, so a template can be sent to someone who never ordered. */
    recipientEnc: text("recipient_enc"),
  },
  (t) => [uniqueIndex("notification_optins_uq").on(t.dealerId, t.recipientHash, t.channel)],
)

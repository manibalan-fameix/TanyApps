import { check, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

/**
 * Addresses no email is sent to again, from any shop or from Tany: the mailbox does not exist (hard bounce), its owner marked us as
 * spam (complaint), or someone asked to stop everything. Only a keyed hash of the address is kept (lib/email/address.ts).
 * One shop's "stop sending me offers" is not here: that is per shop, in notification_optins.
 * Without migration 0071 the app works as before and relies on the provider's own list.
 */
export const emailSuppressions = pgTable(
  "email_suppressions",
  {
    emailHash: text("email_hash").primaryKey(),
    reason: text("reason").notNull(),
    /** Who told us: cloudflare (a bounce or complaint), a person (manual), or the address's owner (unsubscribe). */
    source: text("source").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("email_suppressions_reason", sql`${t.reason} in ('hard_bounce', 'complaint', 'unsubscribed', 'manual')`)],
)

import { foreignKey, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { dealerUsers, dealers } from "./dealers.ts"

/**
 * The phones and computers that asked to hear about one shop's new orders while Tany is closed. A row belongs to a team member, so
 * leaving the team removes it. Without migration 0063 the app works as before and the switch is not offered.
 */
export const pushDevices = pgTable(
  "push_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    /** The browser's push address and keys (lib/push/web-push.ts), encrypted: whoever has them can send this phone a notification. */
    subscriptionEnc: text("subscription_enc").notNull(),
    endpointHash: text("endpoint_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** When this browser last confirmed it. */
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "push_devices_member_fk", columns: [t.dealerId, t.userId], foreignColumns: [dealerUsers.dealerId, dealerUsers.userId] }).onDelete("cascade"),
    uniqueIndex("push_devices_endpoint_uq").on(t.dealerId, t.endpointHash),
    // Signing out, or someone else signing in, clears a browser from every shop at once.
    index("push_devices_hash_idx").on(t.endpointHash),
  ],
)

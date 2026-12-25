import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"

/** A post the owner made to share: chosen listings or an offer, the poster's look and words, and its own tracked link. */
export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** The end of the public link, /s/<code>. Unique within the business. */
    code: text("code").notNull(),
    name: text("name").notNull(),
    /** Everything the owner chose (lib/share/campaign.ts campaignSchema). Posters are drawn from this on the device, never stored. */
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("campaigns_dealer_code_unique").on(t.dealerId, t.code), index("campaigns_dealer_created_idx").on(t.dealerId, t.createdAt)],
)

/** How many visits each campaign link brought, per channel. A counter only: nothing about the visitor is kept. */
export const campaignVisits = pgTable(
  "campaign_visits",
  {
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
    /** lib/analytics/events.ts SOURCES */
    source: text("source").notNull(),
    visits: integer("visits").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.campaignId, t.source] }), index("campaign_visits_dealer_idx").on(t.dealerId)],
)

/** Orders credited to a campaign. Kept apart from `orders`, so taking and showing orders never depends on this feature. */
export const campaignOrders = pgTable(
  "campaign_orders",
  {
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
    /** The order's own unique code. */
    orderCode: text("order_code").primaryKey(),
    /** The app the campaign link was opened from: lib/analytics/events.ts SOURCES */
    source: text("source").notNull(),
  },
  (t) => [index("campaign_orders_dealer_idx").on(t.dealerId)],
)

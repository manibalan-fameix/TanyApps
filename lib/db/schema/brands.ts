import { sql } from "drizzle-orm"
import { boolean, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"
import { industry } from "./enums.ts"

/** Several branches of one business. Created when an owner adds their second branch; a single shop has none. */
export const brands = pgTable("brands", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  industry: industry("industry").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Which brand a business belongs to. Each branch is a complete business (a `dealers` row) with its own plan, orders, stock and staff;
 * this only says which ones go together. Kept apart from `dealers`, so the app keeps working before migration 0061 is applied.
 */
export const brandBranches = pgTable(
  "brand_branches",
  {
    dealerId: uuid("dealer_id").primaryKey().references(() => dealers.id, { onDelete: "cascade" }),
    brandId: uuid("brand_id").notNull().references(() => brands.id, { onDelete: "cascade" }),
    /** What the owner calls it: "Velachery". */
    name: text("name").notNull(),
    /** The business the brand started from. */
    isMain: boolean("is_main").notNull().default(false),
    /** E.164. A number proved by OTP for this branch only. The owner's own number (user_product_phones) stays as it is. */
    verifiedPhone: text("verified_phone"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("brand_branches_brand_idx").on(t.brandId),
    uniqueIndex("brand_branches_name_uq").on(t.brandId, sql`lower(${t.name})`),
    uniqueIndex("brand_branches_main_uq").on(t.brandId).where(sql`${t.isMain}`),
  ],
)

import { boolean, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"

/** Restaurant menu sections ("Starters", "Biryani"). Every row belongs to one dealer (tenant). */
export const menuCategories = pgTable(
  "menu_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    publicSlug: text("public_slug"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("menu_categories_dealer_name_unique").on(t.dealerId, t.name), unique("menu_categories_public_slug_uq").on(t.dealerId, t.publicSlug), index("menu_categories_dealer_idx").on(t.dealerId)],
)

/** Extra product facts (retail): brand, barcode, HSN, GST %, pack size, shelf life, origin, unit. Shown on the product page. `sku` is the shop's item code, set by an ERP sync. */
/** What a professional tells customers about a service (TanyExpert). Every part is optional, and an empty one is not shown. */
export type ServiceGuide = {
  covered: string[]
  notCovered: string[]
  /** What the customer should have ready: water, a power point, some space. */
  needs: string[]
  equipment: { name: string; photo: string }[]
  /** Before and after photos of real work. */
  results: { before: string; after: string }[]
  /** Photos of earlier jobs, shown as a grid. Missing on services saved before it existed. */
  work?: string[]
  /** Short videos of the work: the video, a still shown before it plays, and the same reel on Instagram (optional). */
  reels?: { video: string; poster: string; link: string }[]
}

export type MenuItemDetails = {
  sku?: string
  brand?: string
  barcode?: string
  hsn?: string
  gst?: number
  packSize?: string
  shelfLife?: string
  origin?: string
  unit?: string
  /** TanyExpert: how long one of this service takes, in minutes. */
  durationMinutes?: number
  /** TanyExpert: more photos after the cover (`imageUrl`), in the order customers swipe through them. */
  photos?: string[]
  /** TanyExpert: the sections of the service's details page. */
  guide?: ServiceGuide
  /** Added from the shop's billing software without a selling price: kept hidden, and published by the sync once it has one. */
  awaitingPrice?: boolean
  /** Clothing shops: colour, other colours of the style, size chart, fit, material and specifications (lib/restaurant/fashion.ts). */
  fashion?: import("../../restaurant/fashion.ts").FashionDraft
  /** Clothes and jewellery the shop rents out: days per rental and the refundable deposit (lib/restaurant/rental.ts). Null or missing: for sale. */
  rental?: import("../../restaurant/rental.ts").RentalTerms | null
  /** TanyExpert: part of the price paid online to hold the booking, the rest on the day (lib/experts/advance.ts). */
  advance?: import("../../experts/advance.ts").Advance | null
}

export type MenuPortion = { label: string; price: number }

export const menuItems = pgTable(
  "menu_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => menuCategories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** Whole rupees, like car prices. Portions, when present, override it for display. */
    price: integer("price").notNull(),
    /** The price before an offer. When higher than `price`, the dish is shown as on offer. */
    compareAtPrice: integer("compare_at_price"),
    portions: jsonb("portions").$type<MenuPortion[]>().notNull().default([]),
    imageUrl: text("image_url"),
    details: jsonb("details").$type<MenuItemDetails>().notNull().default({}),
    /** Units left. Null means stock is not tracked and the dish is only ever Available or Sold out. */
    stockQuantity: integer("stock_quantity"),
    published: boolean("published").notNull().default(true),
    isVeg: boolean("is_veg").notNull().default(true),
    isAvailable: boolean("is_available").notNull().default(true),
    isFeatured: boolean("is_featured").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("menu_items_public_id_idx").on(t.dealerId, t.published, t.id), index("menu_items_dealer_idx").on(t.dealerId), index("menu_items_category_idx").on(t.categoryId)],
)

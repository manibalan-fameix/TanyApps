import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"
import { orders } from "./restaurant.ts"

export type ShippingPreferences = {
  lengthCm: number
  breadthCm: number
  heightCm: number
  /** The last parcel's weight shared over its items, so a bigger order is suggested a heavier parcel. */
  weightPerItemKg: number
  /** The courier (or Quick rider) the shop booked last time. */
  courierName: string
  quick: boolean
}

/**
 * A shop's own courier account (Shiprocket first). The shop creates an API user in its Shiprocket panel and enters it here, so
 * shipments are booked in the shop's own account, against its own KYC and wallet. The password and the token Shiprocket gives
 * for it are sealed under the shop's own key; the webhook token too, so the owner can see it again to paste into Shiprocket.
 */
export const shippingAccounts = pgTable(
  "shipping_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** shiprocket */
    provider: text("provider").notNull().default("shiprocket"),
    /** The API user's email, shown to the owner. */
    login: text("login").notNull(),
    passwordEnc: text("password_enc").notNull(),
    /** The courier's own bearer token and when it runs out (Shiprocket: 10 days). Renewed from the password. */
    tokenEnc: text("token_enc"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    /** The pickup address name, as the shop saved it in its courier panel. */
    pickupLocation: text("pickup_location").notNull().default(""),
    /** Sent by the courier in a header with every tracking update, so only this shop's account can report on its shipments. */
    webhookTokenEnc: text("webhook_token_enc").notNull(),
    /** The shop's usual parcel and courier, learnt from its last booking, so the next one is filled in. */
    preferences: jsonb("preferences").$type<ShippingPreferences>(),
    /** connected | failed (the courier stopped accepting the API user) */
    status: text("status").notNull().default("connected"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("shipping_accounts_dealer_uq").on(t.dealerId)],
)

export type ShipmentEvent = { at: string; status: string; location?: string }

/** One parcel booked with a courier for an order. A cancelled shipment stays, and the order can be shipped again. */
export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("shiprocket"),
    /** The courier's own ids for the order and the shipment. */
    externalOrderId: text("external_order_id").notNull(),
    externalShipmentId: text("external_shipment_id").notNull(),
    awb: text("awb"),
    courierName: text("courier_name"),
    /** No longer written: the label shows the shopper's address and its link opens for anyone, so it is fetched fresh to print (labelLink). Kept because release migrations only add. */
    labelUrl: text("label_url"),
    /** The courier's own words for where it is, such as PICKUP SCHEDULED or DELIVERED. */
    status: text("status").notNull().default("NEW"),
    /** Tany's view: booked | in_transit | delivered | cancelled | returned */
    stage: text("stage").notNull().default("booked"),
    events: jsonb("events").$type<ShipmentEvent[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("shipments_order_idx").on(t.dealerId, t.orderId), index("shipments_awb_idx").on(t.dealerId, t.awb)],
)

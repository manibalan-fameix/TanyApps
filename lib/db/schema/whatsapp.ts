import { boolean, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"

/** A business's own WhatsApp Business number (lib/whatsapp). One per business, and a number belongs to one business. */
export const whatsappAccounts = pgTable(
  "whatsapp_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** connected | paused (Meta refused for an account-wide reason) | disconnected */
    status: text("status").notNull().default("connected"),
    wabaId: text("waba_id").notNull(),
    /** Null once disconnected, which frees the number for another business. */
    phoneNumberId: text("phone_number_id"),
    /** The business's own number and verified name, as Meta reports them. */
    displayPhone: text("display_phone").notNull().default(""),
    displayName: text("display_name").notNull().default(""),
    /** The Meta access token, encrypted under this business's own key (lib/crypto). Removed on disconnect. */
    tokenEnc: text("token_enc"),
    /** The owner's switch. Off until they turn it on. */
    updatesEnabled: boolean("updates_enabled").notNull().default(false),
    /** Order updates the owner has turned off (lib/whatsapp/updates.ts keys). */
    disabledUpdates: jsonb("disabled_updates").$type<string[]>().notNull().default([]),
    lastErrorCode: integer("last_error_code"),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_accounts_dealer_uq").on(t.dealerId), uniqueIndex("whatsapp_accounts_phone_uq").on(t.phoneNumberId)],
)

/** The message templates Tany submitted to a business's own WhatsApp account. Only Meta changes `status`. */
export const whatsappTemplates = pgTable(
  "whatsapp_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    updateKey: text("update_key").notNull(),
    name: text("name").notNull(),
    language: text("language").notNull().default("en"),
    metaTemplateId: text("meta_template_id"),
    /** not_submitted | pending | approved | rejected */
    status: text("status").notNull().default("not_submitted"),
    category: text("category").notNull().default("utility"),
    rejectionReason: text("rejection_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_templates_dealer_key_uq").on(t.dealerId, t.updateKey, t.language)],
)

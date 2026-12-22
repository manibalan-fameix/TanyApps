import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import type { TemplateButton } from "../../tany-whatsapp/templates/model.ts"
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

/** What a business's own message template says. Kept beside the Meta record, so a draft can be edited before it is sent for review. */
export type WhatsAppTemplateContent = {
  header: string
  body: string
  footer: string
  /** The team's button format (lib/tany-whatsapp/templates/model.ts): quick replies, up to two website links and one call button. */
  buttons: TemplateButton[]
  /** An example value per {{n}}, in order. Meta reviews the template with these. */
  examples: string[]
}

/**
 * Templates a business writes for itself, usually from one of Tany's starters, and sends to its own WhatsApp account for Meta's
 * review. Separate from `whatsapp_templates`, which are Tany's fixed order updates. Only Meta's answer moves a row to approved.
 */
export const whatsappMessageTemplates = pgTable(
  "whatsapp_message_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** Meta's name: lowercase letters, digits and underscores. Unique per business and language. */
    name: text("name").notNull(),
    /** utility | marketing. Meta may change it after review. */
    category: text("category").notNull().default("utility"),
    language: text("language").notNull().default("en"),
    content: jsonb("content").$type<WhatsAppTemplateContent>().notNull(),
    /** The starter it was made from, if any (lib/tany-whatsapp/templates/starters.ts). */
    starterKey: text("starter_key"),
    metaTemplateId: text("meta_template_id"),
    /** draft | pending | approved | rejected */
    status: text("status").notNull().default("draft"),
    rejectionReason: text("rejection_reason"),
    /** When it was last sent to customers, and to how many. */
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    lastSentCount: integer("last_sent_count"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_message_templates_name_uq").on(t.dealerId, t.name, t.language)],
)

/** One keyword rule of the auto-reply bot. */
export type WhatsAppBotRule = {
  id: string
  /** The automation's name in the owner's list. Older rules have none and show their menu title or first keyword. */
  name?: string
  /** Words or short phrases, lowercase. A message matches when it is one of them, or contains one as a whole word. */
  keywords: string[]
  reply: string
  /** Also shown as a choice in the bot's menu, under this title (up to 24 characters). */
  menuTitle: string
  enabled: boolean
}

/** The bot's own wording and switches. Every text has a Tany default (lib/whatsapp/bot.ts), so an empty one is never sent. */
export type WhatsAppBotSettings = {
  welcome: string
  /** Sent instead of the menu when the shop is closed by its business hours. */
  awayEnabled: boolean
  away: string
  fallback: string
  /** Built-in answers that read the shop's own data. */
  catalogue: boolean
  orderStatus: boolean
  hours: boolean
  contact: boolean
  /** Lets customers ask for offers on WhatsApp, which is the consent marketing templates need. */
  offers: boolean
}

/**
 * A business's auto-reply bot: settings, keyword rules and counts of what it answered. One per business. No customer message,
 * number or name is stored here: the bot reads a message, answers it, and keeps only a count per kind of answer.
 */
export const whatsappBots = pgTable(
  "whatsapp_bots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    settings: jsonb("settings").$type<Partial<WhatsAppBotSettings>>().notNull().default({}),
    rules: jsonb("rules").$type<WhatsAppBotRule[]>().notNull().default([]),
    /** Replies by kind of answer (menu, catalogue, order, rule, fallback...). */
    counts: jsonb("counts").$type<Record<string, number>>().notNull().default({}),
    lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_bots_dealer_uq").on(t.dealerId)],
)

/**
 * One customer's WhatsApp conversation with a business (the Chats screen). The number, name and last-message preview are sealed
 * under the business's key (lib/db/sealed.ts); `contactHash` finds the conversation without decrypting. Kept 90 days after the
 * last message (lib/whatsapp/chats.ts).
 */
export const whatsappConversations = pgTable(
  "whatsapp_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    contactHash: text("contact_hash").notNull(),
    contactPhone: text("contact_phone").notNull(),
    contactName: text("contact_name").notNull().default(""),
    lastPreview: text("last_preview").notNull().default(""),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    /** The customer's last message: free text can be sent for 24 hours after it. */
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
    unread: integer("unread").notNull().default(0),
    /** The owner turned the auto-reply bot off for this one conversation. */
    botOff: boolean("bot_off").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_conversations_contact_uq").on(t.dealerId, t.contactHash), index("whatsapp_conversations_recent_idx").on(t.dealerId, t.lastMessageAt)],
)

/** One message in a conversation, either way. The text is sealed. Pictures and voice notes stay with Meta and are fetched on view. */
export const whatsappChatMessages = pgTable(
  "whatsapp_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").notNull().references(() => whatsappConversations.id, { onDelete: "cascade" }),
    /** in: from the customer. out: from the shop. bot: from the auto-reply bot. */
    direction: text("direction").notNull(),
    /** Meta's message id ("wamid..."), to drop duplicates and apply receipts. Null while a send is unknown. */
    waMessageId: text("wa_message_id"),
    /** text | image | audio | video | document | sticker | location | other */
    kind: text("kind").notNull().default("text"),
    body: text("body").notNull().default(""),
    mediaId: text("media_id"),
    mediaMime: text("media_mime"),
    /** received | sent | delivered | read | failed | unknown */
    status: text("status").notNull().default("received"),
    sentBy: uuid("sent_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_chat_messages_wamid_uq").on(t.dealerId, t.waMessageId), index("whatsapp_chat_messages_conv_idx").on(t.conversationId, t.createdAt)],
)

/**
 * A customer proving their number by sending one WhatsApp message (lib/auth/whatsapp-verify.ts). The sign-in page shows a short code;
 * the customer sends it to the shop's number (or Tany's), and the message's sender is the proven number. Global, because a message
 * to Tany's number names no shop until its code is looked up. Holds no number in the clear: only a keyed hash of the code and, once
 * the message arrives, the number sealed with the shop's key. Lives five minutes and is used once.
 */
export const phoneVerifications = pgTable("phone_verifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull().unique(),
  /** shop: the message must go to the shop's own number. tany: to Tany's number. */
  via: text("via").notNull(),
  phoneEnc: text("phone_enc"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("phone_verifications_expires_idx").on(t.expiresAt)])

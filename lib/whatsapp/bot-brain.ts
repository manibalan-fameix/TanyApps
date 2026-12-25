/**
 * The auto-reply bot's decisions, with no database or Meta: what a customer's message asks for, the bot's default wording, and
 * its menu. lib/whatsapp/bot.ts reads the shop's data and sends the answer. Pure, so the settings screen can preview it too.
 */
import type { WhatsAppBotRule, WhatsAppBotSettings } from "../db/schema/whatsapp"

export type { WhatsAppBotRule, WhatsAppBotSettings }

/** What the bot answers with. `rule:<id>` is one of the shop's own keyword rules. */
export type BotIntent = "menu" | "catalogue" | "orders" | "hours" | "contact" | "offers_on" | "offers_off" | "away" | "fallback" | `rule:${string}`

export const MAX_RULES = 30
export const MAX_KEYWORDS = 10
export const MAX_REPLY = 900
export const MAX_MENU_RULES = 5
export const MENU_TITLE_MAX = 24

export const DEFAULT_SETTINGS: WhatsAppBotSettings = {
  welcome: "",
  awayEnabled: true,
  away: "",
  fallback: "",
  catalogue: true,
  orderStatus: true,
  hours: true,
  contact: true,
  offers: true,
}

export const settingsWithDefaults = (stored: Partial<WhatsAppBotSettings> | null | undefined): WhatsAppBotSettings => ({ ...DEFAULT_SETTINGS, ...(stored ?? {}) })

/** Wording per kind of business. */
export type BotWords = { shop: string; items: string; Items: string; catalogue: string; order: string; Orders: string }

export function botWords(kind: "order" | "visit" | "online", items: string, catalogue: string, shop: string): BotWords {
  const booking = kind !== "order"
  return { shop, items, Items: items.charAt(0).toUpperCase() + items.slice(1), catalogue, order: booking ? "booking" : "order", Orders: booking ? "My bookings" : "Track my order" }
}

export const defaultWelcome = (w: BotWords) => `Hi! Welcome to ${w.shop}. How can we help you today? Tap Menu to choose.`
export const defaultAway = (w: BotWords, next: string | null) =>
  `Thanks for your message! ${w.shop} is closed right now${next ? ` and opens ${next}` : ""}. You can still see our ${w.items} and ${w.order === "order" ? "order" : "book"} online any time.`
export const defaultFallback = (w: BotWords) => `Sorry, I did not catch that. Tap Menu to see what I can help with, or choose "Call or visit us" to reach ${w.shop}.`

/** Lowercase words separated by single spaces, punctuation and emoji removed, any script kept. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
}

/** True when the message is a keyword, or holds it as whole words. */
export function mentions(message: string, keyword: string): boolean {
  const k = normalise(keyword)
  return k !== "" && ` ${message} `.includes(` ${k} `)
}

// Everyday words customers type, in English and as typed in Tamil and Hindi in Latin letters.
export const GREETING_WORDS = ["hi", "hii", "hiii", "hello", "helo", "hey", "hai", "start", "help", "vanakkam", "namaste", "namaskar", "good morning", "good evening", "வணக்கம்", "नमस्ते"]
export const CATALOGUE_WORDS = ["menu", "price", "prices", "price list", "rate", "rates", "catalogue", "catalog", "products", "items", "dishes", "services", "list", "order now", "show me", "what do you have", "available"]
export const ORDERS_WORDS = ["track", "tracking", "status", "my order", "my orders", "order status", "where is my order", "booking", "my booking", "bookings", "delivery"]
export const HOURS_WORDS = ["timing", "timings", "time", "hours", "open", "opening", "close", "closing", "closed", "today open"]
export const CONTACT_WORDS = ["call", "contact", "phone", "number", "address", "location", "where", "directions", "map", "talk", "human", "person", "agent", "owner", "manager"]
export const OFFERS_WORDS = ["offer", "offers", "discount", "discounts", "deal", "deals", "coupon", "coupons", "sale"]

const any = (message: string, words: string[]) => words.some((w) => mentions(message, w))

/** "Stop offers" ends offers only; a plain STOP (lib/whatsapp/updates.ts) ends every message. */
export const isStopOffers = (text: string) => /^\s*stop\s+(offers?|promotions?|marketing)\s*[.!]*\s*$/i.test(text)
export const isStartOffers = (text: string) => /^\s*(start|send|get|yes)\s+(offers?|me offers)\s*[.!]*\s*$/i.test(text)

export type BotState = { settings: WhatsAppBotSettings; rules: WhatsAppBotRule[]; openNow: boolean | null; firstToday: boolean }

/**
 * What to answer. A tap on one of the bot's own buttons or menu rows says exactly what it wants. Typed words go to the shop's own
 * rules first, then to the built-in answers. A closed shop answers a first hello with its away note.
 */
export function decide(input: { text: string; choice: string | null }, state: BotState): BotIntent {
  const { settings, rules } = state
  const active = rules.filter((r) => r.enabled)
  if (input.choice) {
    if (input.choice.startsWith("rule:") && active.some((r) => `rule:${r.id}` === input.choice)) return input.choice as BotIntent
    if (["menu", "catalogue", "orders", "hours", "contact", "offers_on"].includes(input.choice)) return builtIn(input.choice as BotIntent, settings)
  }
  if (isStopOffers(input.text)) return "offers_off"
  if (isStartOffers(input.text) && settings.offers) return "offers_on"
  const message = normalise(input.text)
  for (const rule of active) if (rule.keywords.some((k) => mentions(message, k))) return `rule:${rule.id}`
  const greeting = message === "" || any(message, GREETING_WORDS)
  if (greeting && state.openNow === false && settings.awayEnabled && state.firstToday) return "away"
  if (greeting) return "menu"
  if (any(message, ORDERS_WORDS)) return builtIn("orders", settings)
  if (any(message, OFFERS_WORDS) && settings.offers) return "offers_on"
  if (any(message, CATALOGUE_WORDS)) return builtIn("catalogue", settings)
  if (any(message, HOURS_WORDS)) return builtIn("hours", settings)
  if (any(message, CONTACT_WORDS)) return builtIn("contact", settings)
  if (state.openNow === false && settings.awayEnabled && state.firstToday) return "away"
  return "fallback"
}

/** A built-in answer the owner turned off falls back to the menu, so the customer is never left without a reply. */
function builtIn(intent: BotIntent, s: WhatsAppBotSettings): BotIntent {
  const on: Partial<Record<BotIntent, boolean>> = { catalogue: s.catalogue, orders: s.orderStatus, hours: s.hours, contact: s.contact, offers_on: s.offers }
  return on[intent] === false ? "menu" : intent
}

export type MenuRow = { id: string; title: string; description?: string }

/** The bot's menu: built-in answers that are on, then up to five of the shop's rules. WhatsApp shows at most ten rows. */
export function menuRows(settings: WhatsAppBotSettings, rules: WhatsAppBotRule[], w: BotWords, offeredAlready: boolean): MenuRow[] {
  const rows: MenuRow[] = []
  if (settings.catalogue) rows.push({ id: "catalogue", title: `See ${w.items}`.slice(0, MENU_TITLE_MAX), description: `Prices, and ${w.order === "order" ? "order" : "book"} online` })
  if (settings.orderStatus) rows.push({ id: "orders", title: w.Orders, description: `Where your ${w.order} is now` })
  if (settings.hours) rows.push({ id: "hours", title: "Opening hours", description: "When we are open" })
  if (settings.contact) rows.push({ id: "contact", title: "Call or visit us", description: "Phone number and address" })
  if (settings.offers && !offeredAlready) rows.push({ id: "offers_on", title: "Get offers", description: "Deals from us on WhatsApp" })
  for (const r of rules.filter((r) => r.enabled && r.menuTitle.trim()).slice(0, MAX_MENU_RULES)) rows.push({ id: `rule:${r.id}`, title: r.menuTitle.trim().slice(0, MENU_TITLE_MAX) })
  return rows.slice(0, 10)
}

export type RuleIssue = string | null

/** Checks one rule as the owner saves it. */
export function checkRule(rule: Pick<WhatsAppBotRule, "keywords" | "reply" | "menuTitle">): RuleIssue {
  const words = rule.keywords.map(normalise).filter(Boolean)
  if (words.length === 0 && !rule.menuTitle.trim()) return "Add at least one keyword, or a menu title so customers can tap it."
  if (words.length > MAX_KEYWORDS) return `Use at most ${MAX_KEYWORDS} keywords.`
  if (words.some((w) => w.length > 40)) return "Keep each keyword under 40 characters."
  if (!rule.reply.trim()) return "Write the reply."
  if (rule.reply.length > MAX_REPLY) return `Keep the reply under ${MAX_REPLY} characters.`
  if (rule.menuTitle.length > MENU_TITLE_MAX) return `Keep the menu title under ${MENU_TITLE_MAX} characters.`
  return null
}

/** Starting rules a shop can add with one tap and then edit. */
export const RULE_IDEAS: { title: string; keywords: string[]; reply: string; menuTitle: string }[] = [
  { title: "Delivery area", keywords: ["delivery area", "do you deliver", "deliver to"], reply: "We deliver within 5 km of our shop. Delivery is free on orders above ₹299.", menuTitle: "Delivery area" },
  { title: "Payment options", keywords: ["payment", "upi", "cash", "card", "gpay"], reply: "You can pay by UPI, card or cash on delivery.", menuTitle: "Payment options" },
  { title: "Bulk or party orders", keywords: ["bulk", "party", "catering", "wholesale"], reply: "Yes, we take bulk orders. Please tell us what you need and the date, and we will call you back.", menuTitle: "Bulk orders" },
  { title: "Returns", keywords: ["return", "refund", "exchange", "replace"], reply: "If something is wrong with your order, reply with your order number and a photo within 2 days, and we will make it right.", menuTitle: "Returns and refunds" },
]

/** A rule's name in the owner's list. */
export const ruleName = (rule: Pick<WhatsAppBotRule, "name" | "menuTitle" | "keywords">) => rule.name?.trim() || rule.menuTitle.trim() || rule.keywords[0] || "Keyword reply"

// ---------- the bot as automations ----------
// The owner's Auto-reply screen shows the bot the way the admin side's Automations screen shows automations: each answer is an
// automation with a trigger (the team's trigger names, lib/tany-whatsapp/automations/model.ts), an optional condition and a reply.

export type BuiltInKey = "welcome" | "catalogue" | "orders" | "hours" | "contact" | "offers" | "away" | "fallback"
export const BUILT_IN_KEYS: BuiltInKey[] = ["welcome", "catalogue", "orders", "hours", "contact", "offers", "away", "fallback"]
export const isBuiltInKey = (value: string): value is BuiltInKey => (BUILT_IN_KEYS as string[]).includes(value)

export type BuiltIn = {
  key: BuiltInKey
  name: string
  description: string
  trigger: "conversation.started" | "keyword.matched" | "customer.message.received"
  /** Words that start it; the menu choice also does. */
  keywords: string[]
  condition: string | null
  /** The on-off setting, for answers the owner can switch off. Welcome and fallback always answer. */
  setting: "catalogue" | "orderStatus" | "hours" | "contact" | "offers" | "awayEnabled" | null
  /** The wording the owner writes; the rest are written by Tany from the shop's own details. */
  text: "welcome" | "away" | "fallback" | null
  /** Its key in the bot's counts (lib/whatsapp/bot.ts). */
  countKey: string
  /** What the preview sends to show it. */
  sample: string
}

export function builtIns(w: BotWords): Record<BuiltInKey, BuiltIn> {
  return {
    welcome: { key: "welcome", name: "Welcome menu", description: `Greets the customer and offers the menu of choices.`, trigger: "conversation.started", keywords: GREETING_WORDS, condition: null, setting: null, text: "welcome", countKey: "menu", sample: "Hi" },
    catalogue: { key: "catalogue", name: `${w.Items} and prices`, description: `Sends your top ${w.items} with prices and a link to ${w.order === "order" ? "order" : "book"} online.`, trigger: "keyword.matched", keywords: CATALOGUE_WORDS, condition: null, setting: "catalogue", text: null, countKey: "catalogue", sample: "Price list" },
    orders: { key: "orders", name: w.Orders, description: `Finds the customer's latest ${w.order}s by their number, with a tracking link.`, trigger: "keyword.matched", keywords: ORDERS_WORDS, condition: null, setting: "orderStatus", text: null, countKey: "orders", sample: `Track my ${w.order}` },
    hours: { key: "hours", name: "Opening hours", description: "Sends your hours from Settings, and whether you are open now.", trigger: "keyword.matched", keywords: HOURS_WORDS, condition: null, setting: "hours", text: null, countKey: "hours", sample: "Timings" },
    contact: { key: "contact", name: "Call or visit us", description: "Sends your phone number, address and map link.", trigger: "keyword.matched", keywords: CONTACT_WORDS, condition: null, setting: "contact", text: null, countKey: "contact", sample: "Where are you?" },
    offers: { key: "offers", name: "Get offers", description: "A customer who asks agrees to your Marketing templates. STOP OFFERS ends them.", trigger: "keyword.matched", keywords: OFFERS_WORDS, condition: null, setting: "offers", text: null, countKey: "offers_on", sample: "Offers" },
    away: { key: "away", name: "Away message", description: "Sent once to each customer while you are closed.", trigger: "customer.message.received", keywords: [], condition: "Outside business hours", setting: "awayEnabled", text: "away", countKey: "away", sample: "Hi" },
    fallback: { key: "fallback", name: "When nothing matches", description: "Answers anything the bot does not understand, with the menu.", trigger: "customer.message.received", keywords: [], condition: "No other automation matched", setting: null, text: "fallback", countKey: "fallback", sample: "Can I get it in blue?" },
  }
}

/** Recipes: a ready reply the owner can start from, like the admin side's automation recipes. */
export type BotRecipe = { key: string; name: string; description: string; keywords: string[]; reply: string; menuTitle: string }
export const BOT_RECIPES: BotRecipe[] = RULE_IDEAS.map((idea) => ({
  key: idea.title.toLowerCase().replace(/[^a-z]+/g, "_"),
  name: idea.title,
  description: `Answers questions about ${idea.title.toLowerCase()} with your own words.`,
  keywords: idea.keywords,
  reply: idea.reply,
  menuTitle: idea.menuTitle,
}))

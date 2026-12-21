/**
 * The auto-reply bot: answers a customer who writes to a business's own WhatsApp number, from the business's own data. Called by
 * the webhook (lib/whatsapp/webhook.ts) for each incoming message. The message and the answer are kept, sealed, for the Chats
 * screen (lib/whatsapp/chats.ts), plus a count per kind of answer on the bot's row. Meta allows these free-form answers within 24
 * hours of the message.
 */
import { and, asc, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm"

import { countMetric } from "../core/metrics"
import { rateLimit } from "../core/rate-limit"
import { safeErrorMessage } from "../core/safe-error"
import { phoneHash } from "../crypto/blind-index"
import { encrypt } from "../crypto"
import { menuItems, notificationOptins, orders, whatsappBots } from "../db/schema"
import type { ScopedDb } from "../db/scoped"
import { shareUrl } from "../env"
import { isOpenAt, nextOpeningLabel, summariseHours } from "../hours"
import { type OrderStatus, statusLabel, workKind } from "../restaurant/orders"
import { readProfile } from "../restaurant/profile"
import { storeTerms } from "../verticals/terms"
import { type BotIntent, type BotWords, botWords, decide, defaultAway, defaultFallback, defaultWelcome, menuRows, settingsWithDefaults } from "./bot-brain"
import { botBusiness } from "./lookup"
import { type SendResult, markRead, sendButtons, sendList, sendTextReply } from "./meta"
import { pauseAccount } from "./sender"
import { messageKind } from "./updates"

export type IncomingMessage = { id: string; phone: string; text: string; choice: string | null }

const formatINR = (n: number) => `₹${n.toLocaleString("en-IN")}`
const MENU_BUTTON = { id: "menu", title: "Menu" }
const CATALOGUE_ITEMS = 8
const ORDER_DAYS = 60

/** The text and the tapped choice of an incoming message, whatever its type. Pictures, voice notes and locations read as "". */
export function readIncoming(message: Record<string, unknown>): { text: string; choice: string | null } {
  const o = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
  const s = (v: unknown) => (typeof v === "string" ? v.slice(0, 2000) : "")
  if (message.type === "interactive") {
    const i = o(message.interactive)
    const reply = o(i.button_reply).id ? o(i.button_reply) : o(i.list_reply)
    return { text: s(reply.title), choice: s(reply.id) || null }
  }
  // A quick-reply button on one of the business's templates, such as "Show me".
  if (message.type === "button") return { text: s(o(message.button).text), choice: null }
  return { text: s(o(message.text).body), choice: null }
}

/** The bot is on for this business. Its row is read on every message, so the owner's switch works at once. */
export async function activeBot(db: ScopedDb) {
  const [bot] = await db.whatsappBots.select(undefined, { limit: 1 })
  return bot?.enabled ? bot : null
}

type Business = NonNullable<Awaited<ReturnType<typeof botBusiness>>>

function priceOf(item: typeof menuItems.$inferSelect): string {
  const prices = item.portions.length ? item.portions.map((p) => p.price) : [item.price]
  const low = Math.min(...prices)
  return `${item.portions.length > 1 ? "from " : ""}${formatINR(low)}`
}

async function catalogueText(db: ScopedDb, business: Business, w: BotWords): Promise<string> {
  const items = await db.menuItems.select(and(eq(menuItems.published, true), eq(menuItems.isAvailable, true))!, { orderBy: [desc(menuItems.isFeatured), asc(menuItems.sortOrder), asc(menuItems.name)], limit: CATALOGUE_ITEMS })
  const link = shareUrl(business.slug, "/")
  if (!items.length) return `See our ${w.items} and ${w.order === "order" ? "order" : "book"} here:\n${link}`
  const lines = items.map((i) => `• ${i.name.slice(0, 60)} - ${priceOf(i)}`)
  return `Some of our ${w.items}:\n${lines.join("\n")}\n\nSee everything and ${w.order === "order" ? "order" : "book"} online:\n${link}`
}

async function ordersText(db: ScopedDb, business: Business, w: BotWords, phone: string): Promise<string> {
  const since = new Date(Date.now() - ORDER_DAYS * 24 * 60 * 60_000)
  const recent = await db.orders.select(and(eq(orders.customerPhoneHash, phoneHash(phone)), gt(orders.createdAt, since))!, { orderBy: [desc(orders.createdAt)], limit: 3 })
  if (!recent.length) return `I could not find a recent ${w.order} from this number. If you used another number, open the link in your ${w.order} message, or ${w.order === "order" ? "order" : "book"} here:\n${shareUrl(business.slug, "/")}`
  const work = workKind(business.industry)
  const lines = recent.map((o) => `*${o.code}* - ${statusLabel(o.status as OrderStatus, work)} - ${formatINR(o.total)}\n${shareUrl(business.slug, `/o/${o.code}`)}`)
  return `Your ${recent.length > 1 ? `latest ${w.order}s` : w.order}:\n\n${lines.join("\n\n")}`
}

function hoursText(business: Business, now: Date): string {
  const line = summariseHours(business.hours)
  if (!line) return `Please call us to check our timings${business.phone ? `: ${business.phone}` : ""}.`
  const open = isOpenAt(business.hours, now)
  const next = open === false ? nextOpeningLabel(business.hours, now) : null
  return `Our hours: ${line}.\n${open ? "We are open now." : next ? `We are closed now and open ${next}.` : "We are closed now."}`
}

function contactText(business: Business): string {
  const profile = readProfile(business.profile)
  const parts = [business.phone ? `Call us: ${business.phone}` : "", profile.address ? `Visit us: ${profile.address}` : "", profile.mapsUrl ? `Directions: ${profile.mapsUrl}` : ""].filter(Boolean)
  return parts.length ? `${business.name}\n${parts.join("\n")}` : `You can reach ${business.name} through our website:\n${shareUrl(business.slug, "/")}`
}

async function offersOn(db: ScopedDb, phone: string, now: Date): Promise<void> {
  await db.notificationOptins
    .insert({ recipientHash: phoneHash(phone), recipientEnc: encrypt(phone, db.dealerId), channel: "whatsapp", source: "whatsapp_bot", consentedAt: now, offersAt: now })
    .onConflictDoUpdate({ target: [notificationOptins.dealerId, notificationOptins.recipientHash, notificationOptins.channel], set: { offersAt: now, revokedAt: null, recipientEnc: encrypt(phone, db.dealerId) } })
}

export async function offersOff(db: ScopedDb, phone: string): Promise<void> {
  await db.notificationOptins.update({ offersAt: null }, and(eq(notificationOptins.recipientHash, phoneHash(phone)), eq(notificationOptins.channel, "whatsapp"))!)
}

async function hasOffers(db: ScopedDb, phone: string): Promise<boolean> {
  const rows = await db.notificationOptins.select(and(eq(notificationOptins.recipientHash, phoneHash(phone)), eq(notificationOptins.channel, "whatsapp"), isNotNull(notificationOptins.offersAt), isNull(notificationOptins.revokedAt))!, { limit: 1 })
  return rows.length === 1
}

/** Counts one answer by kind. Rules are counted under their own id, so the owner sees which ones customers use. */
async function count(db: ScopedDb, intent: BotIntent, now: Date): Promise<void> {
  const key = intent.startsWith("rule:") ? intent : intent.replace(/[^a-z_]/g, "")
  await db.whatsappBots.update(
    { counts: sql`${whatsappBots.counts} || jsonb_build_object(${key}::text, coalesce((${whatsappBots.counts} ->> ${key}::text)::int, 0) + 1)` as unknown as Record<string, number>, lastReplyAt: now },
    eq(whatsappBots.enabled, true),
  )
}

/** One answer, ready to send or to show in the settings preview. */
export type BotReply =
  | { type: "list"; body: string; button: string; rows: { id: string; title: string; description?: string }[] }
  | { type: "buttons"; body: string; buttons: { id: string; title: string }[] }
  | { type: "text"; body: string }

type BotRow = typeof whatsappBots.$inferSelect

/**
 * Builds the answer to one intent from the shop's own data. With `phone` null (the settings preview) nothing is recorded and the
 * order answer explains instead of looking a number up.
 */
export async function composeReply(db: ScopedDb, bot: Pick<BotRow, "settings" | "rules">, business: Business, intent: BotIntent, phone: string | null, now: Date): Promise<BotReply> {
  const settings = settingsWithDefaults(bot.settings)
  const kind = messageKind(business.industry, business.businessType)
  const terms = storeTerms(business.industry, business.businessType)
  const w = botWords(kind, terms.items, terms.catalogue, business.name)
  const withMenu = (body: string, extra: { id: string; title: string }[] = []): BotReply => ({ type: "buttons", body, buttons: [...extra, MENU_BUTTON] })
  const menu = async (body: string): Promise<BotReply> => {
    const rows = menuRows(settings, bot.rules, w, settings.offers && phone ? await hasOffers(db, phone) : false)
    return rows.length ? { type: "list", body, button: "Menu", rows } : { type: "text", body }
  }
  if (intent === "menu") return menu(settings.welcome.trim() || defaultWelcome(w))
  if (intent === "fallback") return menu(settings.fallback.trim() || defaultFallback(w))
  if (intent === "away") return withMenu(settings.away.trim() || defaultAway(w, nextOpeningLabel(business.hours, now)), settings.catalogue ? [{ id: "catalogue", title: `See ${w.items}`.slice(0, 20) }] : [])
  if (intent === "catalogue") return withMenu(await catalogueText(db, business, w), settings.orderStatus ? [{ id: "orders", title: w.Orders.slice(0, 20) }] : [])
  if (intent === "orders")
    return withMenu(phone ? await ordersText(db, business, w, phone) : `(The customer sees their own latest ${w.order}s here, found by their WhatsApp number, with a link to follow each one.)`)
  if (intent === "hours") return withMenu(hoursText(business, now))
  if (intent === "contact") return withMenu(contactText(business))
  if (intent === "offers_on") {
    if (phone) await offersOn(db, phone, now)
    return withMenu(`Done! You will get offers from ${business.name} on WhatsApp. Reply STOP OFFERS any time to stop them.`)
  }
  if (intent === "offers_off") {
    if (phone) await offersOff(db, phone)
    return { type: "text", body: `You will not get offers from ${business.name} any more. You will still get updates about your ${w.order}s.` }
  }
  const rule = bot.rules.find((r) => `rule:${r.id}` === intent)
  return withMenu(rule?.reply.trim() || defaultFallback(w))
}

/** What the bot would answer to a typed message or a tapped choice, for the settings screen. Sends and records nothing. */
export async function previewReply(
  db: ScopedDb,
  bot: Pick<BotRow, "settings" | "rules">,
  input: { text: string; choice: string | null },
  now = new Date(),
  options: { closed?: boolean } = {},
): Promise<{ intent: BotIntent; reply: BotReply } | null> {
  const business = await botBusiness(db.dealerId)
  if (!business) return null
  const settings = settingsWithDefaults(bot.settings)
  // The away message's preview pretends the shop is closed.
  const openNow = options.closed ? false : isOpenAt(business.hours, now)
  const intent = decide(input, { settings, rules: bot.rules, openNow, firstToday: true })
  return { intent, reply: await composeReply(db, bot, business, intent, null, now) }
}

export type BotOutcome = "answered" | "duplicate" | "limited" | "failed"

/**
 * Answers one incoming message. `account` must be connected and allowed to send (checked by the caller). Safe if Meta delivers the
 * same message twice: the second one is ignored.
 */
export async function answerWithBot(
  db: ScopedDb,
  bot: BotRow,
  account: { phoneNumberId: string; token: string },
  message: IncomingMessage,
  now = new Date(),
  /** Called with what was sent, so the Chats screen can show the bot's answer. */
  onSent?: (body: string, result: SendResult) => Promise<void>,
): Promise<BotOutcome> {
  const hash = phoneHash(message.phone)
  if (!(await rateLimit(`wa-bot-msg:${db.dealerId}:${message.id.slice(0, 200)}`, 1, 24 * 60 * 60_000, { failClosed: true }))) return "duplicate"
  // A customer, or a loop with another bot, cannot make the business send without end.
  if (!(await rateLimit(`wa-bot:${db.dealerId}:${hash}`, 12, 10 * 60_000, { failClosed: true }))) return "limited"
  const business = await botBusiness(db.dealerId)
  if (!business) return "failed"
  const settings = settingsWithDefaults(bot.settings)
  const openNow = isOpenAt(business.hours, now)
  // The away note goes once in 12 hours; later messages get normal answers.
  const firstToday = openNow === false ? await rateLimit(`wa-bot-away:${db.dealerId}:${hash}`, 1, 12 * 60 * 60_000) : false
  const intent = decide(message, { settings, rules: bot.rules, openNow, firstToday })

  await markRead(account.phoneNumberId, account.token, message.id)
  const reply = await composeReply(db, bot, business, intent, message.phone, now)
  const { phoneNumberId: id, token } = account
  const result: SendResult =
    reply.type === "list" ? await sendList(id, token, message.phone, reply.body, reply.button, reply.rows)
    : reply.type === "buttons" ? await sendButtons(id, token, message.phone, reply.body, reply.buttons)
    : await sendTextReply(id, token, message.phone, reply.body)

  if (onSent && (result.kind === "sent" || result.kind === "unknown")) {
    const shown = reply.type === "list" ? `${reply.body}\n\n${reply.rows.map((r) => `• ${r.title}`).join("\n")}` : reply.type === "buttons" ? `${reply.body}\n\n${reply.buttons.map((b) => `[${b.title}]`).join(" ")}` : reply.body
    await onSent(shown, result).catch((error: unknown) => console.error(`whatsapp bot chat not saved: ${safeErrorMessage(error)}`))
  }
  if (result.kind === "failed" && result.account) await pauseAccount(db, result.code)
  if (result.kind !== "sent" && result.kind !== "unknown") {
    countMetric("whatsapp_bot_failed", { code: String("code" in result ? result.code : null) })
    return "failed"
  }
  try {
    await count(db, intent, now)
  } catch (error) {
    console.error(`whatsapp bot count failed: ${safeErrorMessage(error)}`)
  }
  countMetric("whatsapp_bot_answered", { intent: intent.startsWith("rule:") ? "rule" : intent })
  return "answered"
}


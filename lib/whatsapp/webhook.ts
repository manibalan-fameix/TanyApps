/**
 * What Meta tells us: delivery receipts, template and account changes, and a customer's STOP. Every entry, change and item in a
 * request is handled. Incoming messages are saved, sealed, for the Chats screen (lib/whatsapp/chats.ts). Signature checking is the route's job.
 */
import { and, eq, gt, inArray, isNull, like, ne, or } from "drizzle-orm"

import { messageArrived } from "../auth/whatsapp-verify"
import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { normalizePhone, phoneHash } from "../crypto/blind-index"
import { decrypt } from "../crypto"
import { notifications, whatsappMessageTemplates, whatsappTemplates } from "../db/schema"
import { scopedDb, type ScopedDb } from "../db/scoped"
import { canUseWhatsApp, whatsappSendingEnabled } from "./config"
import { activeBot, answerWithBot, offersOff, readIncoming } from "./bot"
import { type Conversation, applyChatReceipt, recordIncoming, recordOutgoing } from "./chats"
import { isStopOffers } from "./bot-brain"
import { STUCK_SENDING_MS, dealerIdForPhoneNumber, dealerIdsForWaba, planHasWhatsApp } from "./lookup"
import { ACCOUNT_CODES, sendTextReply } from "./meta"
import { revokeConsent } from "./queue"
import { messageRefHash, pauseAccount } from "./sender"
import { templateStatusFromMeta } from "./templates"
import { isStopMessage } from "./updates"

const MAX_ITEMS = 500

const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.slice(0, MAX_ITEMS).filter((v): v is Record<string, unknown> => !!v && typeof v === "object") : [])
const object = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {})
const text = (value: unknown): string => (typeof value === "string" ? value : "")

const notYet = (...earlier: string[]) => or(isNull(notifications.deliveryStatus), inArray(notifications.deliveryStatus, earlier))!

/** Applies one receipt. Status only moves forward. Returns false when Meta should send it again. */
async function applyReceipt(db: ScopedDb, receipt: Record<string, unknown>, now: Date): Promise<boolean> {
  const id = text(receipt.id)
  const status = text(receipt.status)
  if (!id || id.length > 300 || !["sent", "delivered", "read", "failed"].includes(status)) return true
  await applyChatReceipt(db, id, status)
  const [row] = await db.notifications.select(and(eq(notifications.channel, "whatsapp"), eq(notifications.providerRefHash, messageRefHash(id)))!, { limit: 1 })
  if (!row) {
    // The receipt can beat the sender to the database. Ask again only while a send of this business is in flight.
    const inFlight = await db.notifications.count(and(eq(notifications.channel, "whatsapp"), eq(notifications.status, "sending"), gt(notifications.claimedAt, new Date(now.getTime() - STUCK_SENDING_MS)))!)
    return inFlight === 0
  }
  const seconds = Number(receipt.timestamp)
  const at = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : now
  const mine = eq(notifications.id, row.id)
  if (status === "sent") await db.notifications.update({ deliveryStatus: "sent" }, and(mine, isNull(notifications.deliveryStatus))!)
  // A message that arrived did arrive, whatever an earlier receipt said.
  if (status === "delivered") await db.notifications.update({ deliveryStatus: "delivered", deliveredAt: at, status: "sent", error: null, errorCode: null }, and(mine, notYet("sent", "failed"))!)
  if (status === "read") await db.notifications.update({ deliveryStatus: "read", readAt: at, status: "sent", error: null, errorCode: null }, and(mine, or(isNull(notifications.deliveryStatus), ne(notifications.deliveryStatus, "read")))!)
  if (status === "failed") {
    const first = list(receipt.errors)[0]
    const code = typeof first?.code === "number" ? first.code : null
    const changed = await db.notifications.update({ deliveryStatus: "failed", status: "failed", error: "not_delivered", errorCode: code }, and(mine, notYet("sent"))!).returning({ id: notifications.id })
    if (changed.length) {
      countMetric("whatsapp_delivery_failed", { code: String(code) })
      if (code !== null && ACCOUNT_CODES.has(code)) await pauseAccount(db, code)
    }
  }
  return true
}

/**
 * A customer wrote to the business's number. The message is saved for the Chats screen (lib/whatsapp/chats.ts). STOP ends every
 * message and "Stop offers" ends offers. When the owner has turned on the auto-reply bot (lib/whatsapp/bot.ts), and not turned it
 * off for this conversation, it answers; otherwise the shop answers from Chats.
 */
async function handleIncoming(db: ScopedDb, message: Record<string, unknown>, names: Map<string, string>, now: Date): Promise<void> {
  const phone = normalizePhone(text(message.from))
  if (!phone) return
  // "Verify with WhatsApp": a customer sending the sign-in code shown on this shop's sign-in page. It is answered and goes no further
  // (not to Chats, not to the bot).
  if (await verifiedSignIn(db, phone, readIncoming(message).text, now)) return
  let conversation: Conversation | null = null
  try {
    conversation = await recordIncoming(db, { phone, name: names.get(text(message.from)) ?? "", message, now })
  } catch (error) {
    console.error(`whatsapp chat not saved: ${safeErrorMessage(error)}`)
  }
  const { text: body, choice } = readIncoming(message)
  const hash = phoneHash(phone)
  if (isStopMessage(body)) {
    await revokeConsent(db, phone)
    await db.notifications.update({ status: "skipped", error: "no_consent" }, and(eq(notifications.channel, "whatsapp"), eq(notifications.recipientHash, hash), eq(notifications.status, "pending"))!)
    return
  }
  const seconds = Number(message.timestamp)
  // Free text is only allowed within 24 hours of the customer's message.
  if (!Number.isFinite(seconds) || now.getTime() - seconds * 1000 > 23 * 60 * 60_000) return
  const bot = await activeBot(db)
  if (isStopOffers(body) && !bot) {
    await offersOff(db, phone)
    await db.notifications.update({ status: "skipped", error: "no_consent" }, and(eq(notifications.channel, "whatsapp"), eq(notifications.recipientHash, hash), eq(notifications.status, "pending"), like(notifications.template, "custom:%"))!)
    return
  }
  if (!bot || conversation?.botOff) return
  if (!whatsappSendingEnabled() || !canUseWhatsApp(db.dealerId)) return
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  if (!account || account.status !== "connected" || !account.phoneNumberId || !account.tokenEnc) return
  if (!(await planHasWhatsApp(db.dealerId))) return
  const id = text(message.id)
  if (!id) return
  const token = decrypt(account.tokenEnc, db.dealerId)
  try {
    await answerWithBot(db, bot, { phoneNumberId: account.phoneNumberId, token }, { id, phone, text: body, choice }, now, (sent, result) =>
      recordOutgoing(db, { phone, direction: "bot", body: sent, result, now: new Date() }),
    )
  } catch (error) {
    // One message the bot could not answer must not stop the rest of the batch.
    console.error(`whatsapp bot failed: ${safeErrorMessage(error)}`)
  }
}

/** Records a "Verify with WhatsApp" code sent to this shop's number and thanks the customer. True when the message was one. */
async function verifiedSignIn(db: ScopedDb, phone: string, body: string, now: Date): Promise<boolean> {
  let arrived
  try {
    arrived = await messageArrived({ from: phone, text: body, dealerId: db.dealerId }, now)
  } catch (error) {
    console.error(`whatsapp sign-in verification failed: ${safeErrorMessage(error)}`)
    return false
  }
  if (!arrived.matched) return false
  countMetric("whatsapp_verify", { result: arrived.ok ? "verified" : "refused", via: "shop" })
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  // The reply is free (the customer just wrote) and only a courtesy: the sign-in page moves on without it.
  if (account?.status === "connected" && account.phoneNumberId && account.tokenEnc)
    await sendTextReply(account.phoneNumberId, decrypt(account.tokenEnc, db.dealerId), phone, arrived.reply).catch(() => undefined)
  return true
}

/** The names customers gave WhatsApp, by their number as Meta sends it. */
function contactNames(value: Record<string, unknown>): Map<string, string> {
  const names = new Map<string, string>()
  for (const c of list(value.contacts)) {
    const waId = text(c.wa_id)
    const name = text(object(c.profile).name).trim()
    if (waId && name) names.set(waId, name.slice(0, 120))
  }
  return names
}

async function applyTemplateChange(wabaId: string, field: string, value: Record<string, unknown>): Promise<void> {
  const name = text(value.message_template_name)
  const language = text(value.message_template_language)
  if (!name || !language) return
  const set =
    field === "template_category_update"
      ? text(value.new_category) ? { category: text(value.new_category).toLowerCase() } : null
      : { status: templateStatusFromMeta(value.event), rejectionReason: text(value.reason) && text(value.reason) !== "NONE" ? text(value.reason).slice(0, 200) : null }
  if (!set) return
  for (const dealerId of await dealerIdsForWaba(wabaId)) {
    const db = scopedDb(dealerId)
    await db.whatsappTemplates.update({ ...set, updatedAt: new Date() }, and(eq(whatsappTemplates.name, name), eq(whatsappTemplates.language, language))!)
    // The business's own templates. A draft stays a draft: only something sent for review has a Meta status.
    await db.whatsappMessageTemplates.update({ ...set, updatedAt: new Date() }, and(eq(whatsappMessageTemplates.name, name), eq(whatsappMessageTemplates.language, language), ne(whatsappMessageTemplates.status, "draft"))!)
  }
}

/** Meta took the account away from Tany or disabled it. */
const ACCOUNT_GONE = new Set(["ACCOUNT_DELETED", "PARTNER_REMOVED", "DISABLED_UPDATE", "ACCOUNT_VIOLATION"])

/** `retry` asks the route to answer with an error, so Meta delivers the same events again. Handling them twice is safe. */
export async function handleWhatsAppEvents(payload: unknown, now = new Date()): Promise<{ retry: boolean }> {
  let retry = false
  for (const entry of list(object(payload).entry)) {
    for (const change of list(entry.changes)) {
      const field = text(change.field)
      const value = object(change.value)
      if (field === "messages") {
        const phoneNumberId = text(object(value.metadata).phone_number_id)
        const dealerId = phoneNumberId ? await dealerIdForPhoneNumber(phoneNumberId) : null
        if (!dealerId) continue
        const db = scopedDb(dealerId)
        for (const receipt of list(value.statuses)) if (!(await applyReceipt(db, receipt, now))) retry = true
        const names = contactNames(value)
        for (const message of list(value.messages)) await handleIncoming(db, message, names, now)
      } else if (field === "message_template_status_update" || field === "template_category_update") {
        await applyTemplateChange(text(entry.id), field, value)
      } else if (field === "account_update" && ACCOUNT_GONE.has(text(value.event))) {
        const wabaId = text(object(value.waba_info).waba_id) || text(entry.id)
        for (const dealerId of await dealerIdsForWaba(wabaId)) await pauseAccount(scopedDb(dealerId), null)
      }
    }
  }
  return { retry }
}

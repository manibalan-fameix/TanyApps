/**
 * The Chats screen: a business reads what customers write to its WhatsApp number and answers them. Text is sealed under the
 * business's key (lib/db/sealed.ts), so the platform's own queries only ever see ciphertext. Pictures, voice notes and files stay
 * with Meta and are fetched when the shop opens them (app/api/whatsapp/media). Everything is deleted 90 days after it was written.
 */
import { and, desc, eq, inArray, lt } from "drizzle-orm"

import { phoneHash } from "../crypto/blind-index"
import { decrypt } from "../crypto"
import { whatsappChatMessages, whatsappConversations } from "../db/schema"
import type { ScopedDb } from "../db/scoped"
import { canUseWhatsApp } from "./config"
import { planHasWhatsApp } from "./lookup"
import { type SendResult, sendTextReply } from "./meta"
import { pauseAccount } from "./sender"

export const CHAT_DAYS = 90
/** Meta allows free text for 24 hours after the customer's last message. A little is kept back for the send itself. */
export const REPLY_WINDOW_MS = 24 * 60 * 60_000
export const MAX_REPLY = 4096

export type ChatKind = "text" | "image" | "audio" | "video" | "document" | "sticker" | "location" | "other"
export type ChatDirection = "in" | "out" | "bot"
export type Conversation = typeof whatsappConversations.$inferSelect
export type ChatMessage = typeof whatsappChatMessages.$inferSelect

const object = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const str = (v: unknown, max = 4096): string => (typeof v === "string" ? v.slice(0, max) : "")

const MEDIA: Record<string, ChatKind> = { image: "image", audio: "audio", video: "video", document: "document", sticker: "sticker" }
const LABEL: Record<ChatKind, string> = { text: "", image: "Photo", audio: "Voice note", video: "Video", document: "File", sticker: "Sticker", location: "Location", other: "Message" }

/** What one incoming message holds, whatever its type. A media id is only kept if it looks like one. */
export function readChatMessage(message: Record<string, unknown>): { kind: ChatKind; body: string; mediaId: string | null; mediaMime: string | null } {
  const type = str(message.type, 40)
  if (type === "text") return { kind: "text", body: str(object(message.text).body), mediaId: null, mediaMime: null }
  if (type === "interactive") {
    const i = object(message.interactive)
    const reply = object(i.button_reply).title ? object(i.button_reply) : object(i.list_reply)
    return { kind: "text", body: str(reply.title), mediaId: null, mediaMime: null }
  }
  if (type === "button") return { kind: "text", body: str(object(message.button).text), mediaId: null, mediaMime: null }
  if (type === "location") {
    const l = object(message.location)
    const lat = Number(l.latitude)
    const lng = Number(l.longitude)
    const place = [str(l.name, 200), str(l.address, 300)].filter(Boolean).join(", ")
    const at = Number.isFinite(lat) && Number.isFinite(lng) ? `${lat.toFixed(6)},${lng.toFixed(6)}` : ""
    return { kind: "location", body: [place, at].filter(Boolean).join("\n"), mediaId: null, mediaMime: null }
  }
  const kind = MEDIA[type]
  if (kind) {
    const m = object(message[type])
    const id = str(m.id, 64)
    return { kind, body: str(m.caption) || str(m.filename, 200), mediaId: /^\d{1,40}$/.test(id) ? id : null, mediaMime: str(m.mime_type, 100) || null }
  }
  return { kind: "other", body: "", mediaId: null, mediaMime: null }
}

/** One line for the list of conversations. */
export const previewOf = (kind: ChatKind | string, body: string) => (body ? (kind === "text" ? body : `${LABEL[kind as ChatKind] ?? "Message"}: ${body}`) : LABEL[kind as ChatKind] || "Message").slice(0, 120)

/** The customer's conversation, made on their first message. */
async function conversationFor(db: ScopedDb, phone: string, now: Date): Promise<Conversation> {
  const hash = phoneHash(phone)
  const find = async () => (await db.whatsappConversations.select(eq(whatsappConversations.contactHash, hash), { limit: 1 }))[0]
  const found = await find()
  if (found) return found
  await db.whatsappConversations.insert({ contactHash: hash, contactPhone: phone, lastMessageAt: now }).onConflictDoNothing()
  const made = await find()
  if (!made) throw new Error("conversation not saved")
  return made
}

/**
 * Saves a customer's message. Returns the conversation, or null when Meta delivered the same message again (it is then not
 * answered a second time).
 */
export async function recordIncoming(db: ScopedDb, input: { phone: string; name: string; message: Record<string, unknown>; now: Date }): Promise<Conversation | null> {
  const waId = str(input.message.id, 200)
  if (!waId) return null
  const read = readChatMessage(input.message)
  const seconds = Number(input.message.timestamp)
  const at = Number.isFinite(seconds) && seconds > 0 ? new Date(Math.min(seconds * 1000, input.now.getTime())) : input.now
  // A new conversation starts at its first message, so that message also becomes its preview.
  const conversation = await conversationFor(db, input.phone, at)
  const saved = await db.whatsappChatMessages
    .insert({ conversationId: conversation.id, direction: "in", waMessageId: waId, kind: read.kind, body: read.body, mediaId: read.mediaId, mediaMime: read.mediaMime, status: "received", createdAt: at })
    .onConflictDoNothing()
    .returning({ id: whatsappChatMessages.id })
  if (!saved.length) return null
  const newer = !conversation.lastInboundAt || conversation.lastInboundAt < at
  await db.whatsappConversations.update(
    {
      unread: conversation.unread + 1,
      ...(input.name ? { contactName: input.name.slice(0, 120) } : {}),
      ...(newer ? { lastInboundAt: at } : {}),
      ...(conversation.lastMessageAt <= at || !conversation.lastPreview ? { lastMessageAt: at, lastPreview: previewOf(read.kind, read.body) } : {}),
    },
    eq(whatsappConversations.id, conversation.id),
  )
  return { ...conversation, lastInboundAt: newer ? at : conversation.lastInboundAt }
}

/** Saves something the shop or its bot sent, so it shows in the conversation. */
export async function recordOutgoing(db: ScopedDb, input: { phone: string; direction: Exclude<ChatDirection, "in">; body: string; result: SendResult; sentBy?: string | null; now: Date }): Promise<void> {
  const conversation = await conversationFor(db, input.phone, input.now)
  const status = input.result.kind === "sent" ? "sent" : input.result.kind === "unknown" ? "unknown" : "failed"
  await db.whatsappChatMessages
    .insert({ conversationId: conversation.id, direction: input.direction, waMessageId: input.result.kind === "sent" ? input.result.messageId : null, kind: "text", body: input.body, status, sentBy: input.sentBy ?? null, createdAt: input.now })
    .onConflictDoNothing()
  if (status !== "failed") await db.whatsappConversations.update({ lastMessageAt: input.now, lastPreview: previewOf("text", input.body) }, eq(whatsappConversations.id, conversation.id))
}

const ORDER = ["unknown", "sent", "delivered", "read"]

/** A delivery receipt for a message sent from the Chats screen or by the bot. Status only moves forward; failed is final. */
export async function applyChatReceipt(db: ScopedDb, waMessageId: string, status: string): Promise<void> {
  if (!waMessageId || !["sent", "delivered", "read", "failed"].includes(status)) return
  const earlier = status === "failed" ? ["unknown", "sent"] : ORDER.slice(0, ORDER.indexOf(status))
  if (!earlier.length) return
  await db.whatsappChatMessages.update({ status }, and(eq(whatsappChatMessages.waMessageId, waMessageId), inArray(whatsappChatMessages.status, earlier))!)
}

export class ChatError extends Error {}

/** Can the shop type a free answer now? Only within 24 hours of the customer's last message. */
export const canReply = (conversation: Pick<Conversation, "lastInboundAt">, now = new Date()) =>
  conversation.lastInboundAt !== null && now.getTime() - conversation.lastInboundAt.getTime() < REPLY_WINDOW_MS - 60_000

/** The shop answers a customer from the Chats screen. */
export async function sendChatReply(db: ScopedDb, input: { conversationId: string; text: string; userId: string; now?: Date }): Promise<void> {
  const now = input.now ?? new Date()
  const body = input.text.trim()
  if (!body) throw new ChatError("Type a message first.")
  if (body.length > MAX_REPLY) throw new ChatError(`A message can be at most ${MAX_REPLY} characters.`)
  if (!canUseWhatsApp(db.dealerId) || !(await planHasWhatsApp(db.dealerId))) throw new ChatError("WhatsApp chat comes with the Growth plan.")
  const [conversation] = await db.whatsappConversations.select(eq(whatsappConversations.id, input.conversationId), { limit: 1 })
  if (!conversation) throw new ChatError("This conversation no longer exists.")
  if (!canReply(conversation, now)) throw new ChatError("It is more than 24 hours since this customer wrote. WhatsApp only allows an approved message now: send one from Templates.")
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  if (!account || account.status !== "connected" || !account.phoneNumberId || !account.tokenEnc) throw new ChatError(account?.status === "paused" ? "Sending is paused. Fix it on the Setup tab first." : "Connect your WhatsApp number first.")
  const result = await sendTextReply(account.phoneNumberId, decrypt(account.tokenEnc, db.dealerId), conversation.contactPhone, body)
  if (result.kind === "failed" && result.account) await pauseAccount(db, result.code)
  await recordOutgoing(db, { phone: conversation.contactPhone, direction: "out", body, result, sentBy: input.userId, now })
  if (result.kind === "failed" || result.kind === "retry") throw new ChatError("WhatsApp did not take the message. Please try again in a minute.")
}

/** The conversations, newest first. */
export const listConversations = (db: ScopedDb, limit = 200) => db.whatsappConversations.select(undefined, { orderBy: [desc(whatsappConversations.lastMessageAt)], limit })

/** The newest messages of one conversation, oldest first. Opening it marks it read. */
export async function openConversation(db: ScopedDb, id: string, limit = 300): Promise<{ conversation: Conversation; messages: ChatMessage[] } | null> {
  const [conversation] = await db.whatsappConversations.select(eq(whatsappConversations.id, id), { limit: 1 })
  if (!conversation) return null
  const newest = await db.whatsappChatMessages.select(eq(whatsappChatMessages.conversationId, id), { orderBy: [desc(whatsappChatMessages.createdAt)], limit })
  if (conversation.unread) await db.whatsappConversations.update({ unread: 0 }, eq(whatsappConversations.id, id))
  return { conversation: { ...conversation, unread: 0 }, messages: newest.reverse() }
}

export const setChatBot = (db: ScopedDb, id: string, on: boolean) => db.whatsappConversations.update({ botOff: !on }, eq(whatsappConversations.id, id))

/** Deletes one business's messages older than 90 days, and conversations with nothing newer. Safe to run any number of times. */
export async function purgeOldChats(db: ScopedDb, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - CHAT_DAYS * 24 * 60 * 60_000)
  await db.whatsappChatMessages.delete(lt(whatsappChatMessages.createdAt, cutoff))
  await db.whatsappConversations.delete(lt(whatsappConversations.lastMessageAt, cutoff))
}


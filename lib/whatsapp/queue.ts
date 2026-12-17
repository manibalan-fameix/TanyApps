/**
 * Consent, and putting order updates in the outbox (`notifications`). Nothing here talks to Meta: lib/whatsapp/sender.ts does that
 * later, so an order never waits for WhatsApp and a WhatsApp problem never stops one.
 */
import { and, eq, isNull } from "drizzle-orm"

import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { normalizePhone, phoneHash } from "../crypto/blind-index"
import { encrypt } from "../crypto"
import { notificationOptins, notifications, orders, whatsappAccounts } from "../db/schema"
import { scopedDb, type Savepoint, type ScopedDb } from "../db/scoped"
import { isPilotBusiness, whatsappSendingEnabled } from "./config"
import { UPDATE_LIFETIME_MS, type UpdateKey } from "./updates"

export type WhatsAppAccount = typeof whatsappAccounts.$inferSelect

/** The account, only if this business can send updates right now: global switch, pilot, connected, and switched on by the owner. */
export async function sendingAccount(db: ScopedDb): Promise<WhatsAppAccount | null> {
  if (!whatsappSendingEnabled() || !isPilotBusiness(db.dealerId)) return null
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  return account && account.status === "connected" && account.updatesEnabled && account.phoneNumberId && account.tokenEnc ? account : null
}

/** Whether to do any WhatsApp work for this business. Never throws; with the global switch off it does not touch the database. */
export async function whatsappActive(dealerId: string): Promise<boolean> {
  if (!whatsappSendingEnabled() || !isPilotBusiness(dealerId)) return false
  try {
    return (await sendingAccount(scopedDb(dealerId))) !== null
  } catch (error) {
    console.error(`whatsapp check failed: ${safeErrorMessage(error)}`)
    countMetric("whatsapp_check_failed")
    return false
  }
}

const activeOptIn = (hash: string) => and(eq(notificationOptins.recipientHash, hash), eq(notificationOptins.channel, "whatsapp"), isNull(notificationOptins.revokedAt))!

export async function hasConsent(db: ScopedDb, recipientHash: string): Promise<boolean> {
  return (await db.notificationOptins.select(activeOptIn(recipientHash), { limit: 1 })).length === 1
}

/** The customer agreed to order updates from this business. Agreeing again after STOP turns them back on. */
export async function recordConsent(db: ScopedDb, phone: string, source: "checkout"): Promise<void> {
  const e164 = normalizePhone(phone)
  if (!e164) return
  const now = new Date()
  await db.notificationOptins
    .insert({ recipientHash: phoneHash(e164), channel: "whatsapp", source, consentedAt: now })
    .onConflictDoUpdate({
      target: [notificationOptins.dealerId, notificationOptins.recipientHash, notificationOptins.channel],
      set: { consentedAt: now, source, revokedAt: null },
    })
}

/** Checkout's consent tick: recorded only when the business is sending updates, and never allowed to fail the order. */
export async function rememberConsent(dealerId: string, phone: string): Promise<void> {
  if (!(await whatsappActive(dealerId))) return
  try {
    await recordConsent(scopedDb(dealerId), phone, "checkout")
  } catch (error) {
    console.error(`whatsapp consent not recorded: ${safeErrorMessage(error)}`)
    countMetric("whatsapp_consent_failed")
  }
}

/** STOP from this number, for this business only. */
export async function revokeConsent(db: ScopedDb, phone: string): Promise<boolean> {
  const e164 = normalizePhone(phone)
  if (!e164) return false
  const rows = await db.notificationOptins.update({ revokedAt: new Date() }, activeOptIn(phoneHash(e164))).returning({ id: notificationOptins.id })
  return rows.length > 0
}

export const orderDedupeKey = (orderId: string, update: UpdateKey) => `order:${orderId}:${update}`

/**
 * Queues one update for one order, if the business can send, has this update on, and the customer agreed. The row holds no
 * personal data in the clear: the number is encrypted under the business's key, and the message is built when it is sent.
 * A second call for the same order and update does nothing (unique key in the database).
 */
export async function queueOrderUpdate(db: ScopedDb, orderId: string, update: UpdateKey, now = new Date()): Promise<boolean> {
  const account = await sendingAccount(db)
  if (!account || account.disabledUpdates.includes(update)) return false
  const [order] = await db.orders.select(eq(orders.id, orderId), { limit: 1 })
  const phone = order ? normalizePhone(order.customerPhone) : null
  if (!phone) return false
  const hash = phoneHash(phone)
  if (!(await hasConsent(db, hash))) return false
  const rows = await db.notifications
    .insert({
      event: `order.${update}`,
      recipientType: "customer",
      recipientEnc: encrypt(phone, db.dealerId),
      recipientHash: hash,
      channel: "whatsapp",
      template: update,
      payload: { orderId },
      status: "pending",
      dedupeKey: orderDedupeKey(orderId, update),
      nextAttemptAt: now,
      expiresAt: new Date(now.getTime() + UPDATE_LIFETIME_MS),
    })
    .onConflictDoNothing({ target: [notifications.dealerId, notifications.dedupeKey] })
    .returning({ id: notifications.id })
  return rows.length === 1
}

/** `queueOrderUpdate` inside the order's own transaction, without ever failing it. */
export async function queueSafely(savepoint: Savepoint, orderId: string, update: UpdateKey): Promise<void> {
  try {
    await savepoint((db) => queueOrderUpdate(db, orderId, update))
  } catch (error) {
    console.error(`whatsapp update not queued: ${safeErrorMessage(error)}`)
    countMetric("whatsapp_queue_failed")
  }
}

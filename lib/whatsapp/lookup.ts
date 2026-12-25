/**
 * The only WhatsApp queries that are not scoped to one business: finding which business a Meta event belongs to, and which
 * businesses have messages due or to tidy. They return ids (and a business's own public name and number). Every read and
 * write of messages, including tidying, goes through scopedDb(dealerId).
 */
import { type SQL, and, asc, eq, inArray, lt, lte, min, or } from "drizzle-orm"

import { effectivePlanKey } from "../billing/state"
import { unscopedDb } from "../db/client"
import { dealers, notifications, whatsappAccounts, whatsappChatMessages, whatsappConversations } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { getPlan } from "../plans"

export async function dealerIdForPhoneNumber(phoneNumberId: string): Promise<string | null> {
  const [row] = await unscopedDb.select({ dealerId: whatsappAccounts.dealerId }).from(whatsappAccounts).where(eq(whatsappAccounts.phoneNumberId, phoneNumberId)).limit(1)
  return row?.dealerId ?? null
}

/** Several businesses can have numbers under one WhatsApp Business Account. Disconnected ones are not included. */
export async function dealerIdsForWaba(wabaId: string): Promise<string[]> {
  const rows = await unscopedDb
    .select({ dealerId: whatsappAccounts.dealerId })
    .from(whatsappAccounts)
    .where(and(eq(whatsappAccounts.wabaId, wabaId), inArray(whatsappAccounts.status, ["connected", "paused"])))
  return rows.map((r) => r.dealerId)
}

export async function businessContact(dealerId: string): Promise<{ name: string; phone: string | null; industry: string; businessType: string | null } | null> {
  const [row] = await unscopedDb.select({ name: dealers.displayName, phone: dealers.phone, industry: dealers.industry, businessType: dealers.businessType }).from(dealers).where(eq(dealers.id, dealerId)).limit(1)
  return row ?? null
}

/** Automatic updates come with Growth and above. Read on each use, so an upgrade starts them and a downgrade stops them at once. */
export async function planHasWhatsApp(dealerId: string): Promise<boolean> {
  const [row] = await unscopedDb.select({ slug: dealers.slug, plan: dealers.plan, nextPlan: dealers.nextPlan, nextPlanStartsAt: dealers.nextPlanStartsAt }).from(dealers).where(eq(dealers.id, dealerId)).limit(1)
  return row !== undefined && getPlan(effectivePlanKey(row)).whatsappUpdates
}

const whatsapp = eq(notifications.channel, "whatsapp")

/** Connected businesses with a message due (an order update, or one of their own templates; the sender checks the rest), longest waiting first, so one busy business cannot hold up the rest. */
export async function dealersWithDueMessages(now: Date, limit: number): Promise<string[]> {
  const rows = await unscopedDb
    .select({ dealerId: notifications.dealerId, oldest: min(notifications.nextAttemptAt) })
    .from(notifications)
    .innerJoin(whatsappAccounts, and(eq(whatsappAccounts.dealerId, notifications.dealerId), eq(whatsappAccounts.status, "connected")))
    .where(and(whatsapp, eq(notifications.status, "pending"), lte(notifications.nextAttemptAt, now)))
    .groupBy(notifications.dealerId)
    .orderBy(asc(min(notifications.nextAttemptAt)))
    .limit(limit)
  return rows.map((r) => r.dealerId)
}

/** A row left "sending" this long belongs to a run that died: nobody knows whether Meta got it, so it is not sent again. */
export const STUCK_SENDING_MS = 5 * 60_000

export const MESSAGE_RETENTION_DAYS = 90

/**
 * Housekeeping, one business at a time: messages out of date are dropped, interrupted sends become "unknown", and message
 * records past the retention period are deleted. The sweep only finds which businesses need it.
 */
export async function tidyMessages(now: Date): Promise<void> {
  const expired = and(eq(notifications.status, "pending"), lt(notifications.expiresAt, now))!
  const stuck = and(eq(notifications.status, "sending"), lt(notifications.claimedAt, new Date(now.getTime() - STUCK_SENDING_MS)))!
  const old = lt(notifications.createdAt, new Date(now.getTime() - MESSAGE_RETENTION_DAYS * 86_400_000))
  const due = await unscopedDb.selectDistinct({ dealerId: notifications.dealerId }).from(notifications).where(and(whatsapp, or(expired, stuck, old)))
  for (const { dealerId } of due) {
    const db = scopedDb(dealerId)
    const mine = (condition: SQL) => and(eq(notifications.channel, "whatsapp"), condition)!
    await db.notifications.update({ status: "unknown", error: "interrupted" }, mine(stuck))
    await db.notifications.update({ status: "skipped", error: "expired" }, mine(expired))
    await db.notifications.delete(mine(old))
  }
}

/** What the auto-reply bot says about the business itself: its public name, number, hours, address and storefront. */
export async function botBusiness(dealerId: string) {
  const [row] = await unscopedDb
    .select({ name: dealers.displayName, slug: dealers.slug, phone: dealers.phone, industry: dealers.industry, businessType: dealers.businessType, hours: dealers.businessHours, profile: dealers.profile })
    .from(dealers)
    .where(eq(dealers.id, dealerId))
    .limit(1)
  return row ?? null
}

/** Businesses holding chat messages or conversations older than `cutoff`, for the daily tidy (lib/whatsapp/chats.ts). */
export async function dealersWithOldChats(cutoff: Date, limit = 500): Promise<string[]> {
  const [a, b] = await Promise.all([
    unscopedDb.selectDistinct({ dealerId: whatsappChatMessages.dealerId }).from(whatsappChatMessages).where(lt(whatsappChatMessages.createdAt, cutoff)).limit(limit),
    unscopedDb.selectDistinct({ dealerId: whatsappConversations.dealerId }).from(whatsappConversations).where(lt(whatsappConversations.lastMessageAt, cutoff)).limit(limit),
  ])
  return [...new Set([...a, ...b].map((r) => r.dealerId))]
}

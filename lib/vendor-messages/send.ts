/**
 * Sends vendors their account messages from Tany's own WhatsApp number. Off unless VENDOR_MESSAGES_ENABLED is "true".
 *
 * Each message is claimed in `notifications` before it is sent, under a key that can exist once per business, so it never goes twice.
 * The claim is written as "sending", never "pending": a shop's own sender (lib/whatsapp/sender.ts) takes only "pending" rows, so it
 * can never send one of these from the shop's number.
 */
import { and, asc, eq, gt, lte, notExists, sql } from "drizzle-orm"

import { isOtpBlocked } from "../auth/otp-access"
import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { normalizePhone, phoneHash } from "../crypto/blind-index"
import { encrypt } from "../crypto"
import { unscopedDb } from "../db/client"
import { dealerUsers, dealers, notifications, users } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { getUserPhone } from "../tenant/user-phone"
import { type VendorMessageResult, deliverVendorMessage, signInCodeWorkspace } from "../whatsapp/workspace"
import { TRIAL_NOTICE_MS, type VendorAccount, type VendorEvent, type VendorMessage, WELCOME_WINDOW_MS, reminderHours, trialEndingMessage, welcomeMessage } from "./messages"

export const PER_RUN = 20
/** No new send starts after this, so a run ends inside the cron call's 25 seconds. */
export const BUDGET_MS = 10_000

/** When set, only these numbers get messages. Always needed outside production, where the data can hold real vendors' numbers. */
function onlyTo(): Set<string> | null {
  const list = (process.env.VENDOR_MESSAGES_ONLY_TO ?? "").split(",").map((n) => normalizePhone(n)).filter((n): n is string => Boolean(n))
  return list.length ? new Set(list) : null
}

type Workspace = NonNullable<ReturnType<typeof signInCodeWorkspace>>
export type Deps = { deliver?: typeof deliverVendorMessage; clock?: () => number }

/** Whether messages may go out from here, and to whom. `allowed` null means everyone (production without a list). */
export function vendorSending(): { workspace: Workspace; allowed: Set<string> | null } | { off: string } {
  if (process.env.VENDOR_MESSAGES_ENABLED?.trim() !== "true") return { off: "vendor messages are off" }
  const allowed = onlyTo()
  if (!allowed && process.env.NODE_ENV !== "production") return { off: "set VENDOR_MESSAGES_ONLY_TO to your own number first" }
  const workspace = signInCodeWorkspace()
  return workspace ? { workspace, allowed } : { off: "the messaging service is not set up" }
}

/** The owner's number for this product, or null when there is none or it must not be messaged. */
export async function ownerNumber(ownerId: string, industry: "restaurants" | "experts", allowed: Set<string> | null): Promise<string | null> {
  const phone = normalizePhone((await getUserPhone(ownerId, industry)) ?? "")
  return !phone || (allowed && !allowed.has(phone)) || (await isOtpBlocked(phone)) ? null : phone
}

/** Claims a message under its key, then sends it. Null when it was claimed before. After "not_sent" the claim is given back. */
export async function sendOnce(
  workspace: Workspace, dealerId: string, phone: string, event: VendorEvent, dedupeKey: string, message: VendorMessage, now: Date, deliver = deliverVendorMessage,
): Promise<VendorMessageResult["kind"] | null> {
  const db = scopedDb(dealerId)
  const [claim] = await db.notifications
    .insert({
      event: `vendor.${event}`, recipientType: "operator", recipientEnc: encrypt(phone, dealerId), recipientHash: phoneHash(phone),
      channel: "whatsapp", template: message.template, status: "sending", attempts: 1, claimedAt: now, dedupeKey,
    })
    .onConflictDoNothing({ target: [notifications.dealerId, notifications.dedupeKey] })
    .returning({ id: notifications.id })
  if (!claim) return null // another run has it
  const mine = eq(notifications.id, claim.id)
  const result = await deliver(workspace, phone, message.template, message.parameters)
  countMetric("vendor_message", { event, result: result.kind })
  if (result.kind === "not_sent") {
    // Nothing went out: give the claim back, so the message goes once the template or the number is ready.
    await db.notifications.delete(mine)
    console.error(`vendor message waiting: ${message.template} ${result.reason}`)
  } else if (result.kind === "sent") await db.notifications.update({ status: "sent", sentAt: now }, mine)
  else {
    await db.notifications.update({ status: result.kind, error: result.kind === "failed" ? "refused" : "no_answer" }, mine)
    console.error(`vendor message ${result.kind}: ${message.template} ${result.reason}`)
  }
  return result.kind
}

type Candidate = VendorAccount & { id: string; ownerId: string }

/** Restaurants that may be due this message and were never sent it, oldest first. */
async function candidates(event: "welcome" | "trial_ending", now: Date): Promise<Candidate[]> {
  const due =
    event === "welcome"
      ? gt(dealers.createdAt, new Date(now.getTime() - WELCOME_WINDOW_MS))
      : and(gt(dealers.trialEndsAt, now), lte(dealers.trialEndsAt, new Date(now.getTime() + TRIAL_NOTICE_MS)))
  return unscopedDb
    .selectDistinctOn([dealers.createdAt, dealers.id], {
      id: dealers.id, ownerId: users.id, ownerName: users.name,
      slug: dealers.slug, industry: dealers.industry, displayName: dealers.displayName, plan: dealers.plan, billingCycle: dealers.billingCycle,
      trialEndsAt: dealers.trialEndsAt, paidThrough: dealers.paidThrough, subscriptionStatus: dealers.subscriptionStatus, cancelRequestedAt: dealers.cancelRequestedAt,
      nextPlan: dealers.nextPlan, nextBillingCycle: dealers.nextBillingCycle, nextPlanStartsAt: dealers.nextPlanStartsAt,
    })
    .from(dealers)
    .innerJoin(dealerUsers, and(eq(dealerUsers.dealerId, dealers.id), eq(dealerUsers.role, "owner")))
    .innerJoin(users, eq(users.id, dealerUsers.userId))
    .where(and(eq(dealers.industry, "restaurants"), due, notExists(unscopedDb.select({ one: sql`1` }).from(notifications).where(and(eq(notifications.dealerId, dealers.id), eq(notifications.dedupeKey, `vendor:${event}`))))))
    .orderBy(asc(dealers.createdAt), asc(dealers.id), asc(users.id))
    .limit(200)
}

export async function sendVendorMessages(now = new Date(), deps: Deps = {}): Promise<string> {
  const sending = vendorSending()
  if ("off" in sending) return sending.off
  const { workspace, allowed } = sending
  const clock = deps.clock ?? Date.now
  const started = clock()
  const counts: Record<string, number> = {}
  const count = (key: string) => void (counts[key] = (counts[key] ?? 0) + 1)
  /** Templates the service cannot send yet. Their messages wait for a later run. */
  const waiting = new Set<string>()
  let total = 0

  for (const event of ["welcome", "trial_ending"] as const) {
    if (event === "trial_ending" && !reminderHours(now)) continue
    for (const account of await candidates(event, now)) {
      if (total >= PER_RUN || clock() - started > BUDGET_MS) break
      try {
        const message = event === "welcome" ? welcomeMessage(account, now) : trialEndingMessage(account, now)
        if (!message || waiting.has(message.template)) continue
        const phone = await ownerNumber(account.ownerId, "restaurants", allowed)
        if (!phone) continue
        const kind = await sendOnce(workspace, account.id, phone, event, `vendor:${event}`, message, now, deps.deliver)
        if (!kind) continue
        total++
        count(kind)
        if (kind === "not_sent") waiting.add(message.template)
      } catch (error) {
        // A claim left as "sending" is never sent again: nobody knows whether it went out.
        count("error")
        console.error(`vendor message failed for one business: ${safeErrorMessage(error)}`)
      }
    }
  }
  return Object.keys(counts).length ? Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ") : "nothing to send"
}

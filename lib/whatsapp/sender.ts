/**
 * Sends queued order updates. Run every minute by the cron worker (lib/core/jobs/send-whatsapp.ts).
 * A row is claimed before it is sent and is never sent again unless Meta clearly said it did not take it.
 */
import { and, asc, eq, lte, sql } from "drizzle-orm"

import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { blindIndex } from "../crypto/blind-index"
import { decrypt, encrypt } from "../crypto"
import { notifications, orders, whatsappAccounts } from "../db/schema"
import { scopedDb, type ScopedDb } from "../db/scoped"
import { whatsappSendingEnabled } from "./config"
import { businessContact, dealersWithDueMessages, tidyMessages } from "./lookup"
import { type SendResult, sendTemplate } from "./meta"
import { hasConsent, sendingAccount } from "./queue"
import { TEMPLATE_LANGUAGE, isUpdateKey, templateParameters, updateStillTrue } from "./updates"

export const MAX_ATTEMPTS = 5
const RETRY_MINUTES = [1, 2, 5, 15]
const PER_BUSINESS = 5
const PER_RUN = 20
/** No new send starts after this, so a run ends inside the cron call's 25 seconds even if the last send times out. */
const BUDGET_MS = 12_000

export const messageRefHash = (messageId: string) => blindIndex("wa_message", messageId)

/** Meta refused for an account-wide reason: stop sending for this business until the owner has fixed it. */
export async function pauseAccount(db: ScopedDb, code: number | null): Promise<void> {
  await db.whatsappAccounts.update({ status: "paused", lastErrorCode: code, updatedAt: new Date() }, eq(whatsappAccounts.status, "connected"))
  countMetric("whatsapp_account_paused", { code: String(code) })
}

type Row = typeof notifications.$inferSelect
type Outcome = "sent" | "retry" | "failed" | "unknown" | "skipped" | "taken"

/** Checks everything again at the moment of sending, and returns what to send or why not. */
async function prepare(db: ScopedDb, row: Row, now: Date) {
  const account = await sendingAccount(db)
  if (!account) return { skip: "sending_off" } as const
  if (!isUpdateKey(row.template) || account.disabledUpdates.includes(row.template)) return { skip: "update_off" } as const
  const update = row.template
  if (row.expiresAt && row.expiresAt <= now) return { skip: "expired" } as const
  if (!(await hasConsent(db, row.recipientHash))) return { skip: "no_consent" } as const
  const orderId = typeof row.payload.orderId === "string" ? row.payload.orderId : null
  const [order] = orderId ? await db.orders.select(eq(orders.id, orderId), { limit: 1 }) : []
  if (!order || !updateStillTrue(update, order.status)) return { skip: "order_changed" } as const
  const [template] = (await db.whatsappTemplates.select()).filter((t) => t.updateKey === update && t.language === TEMPLATE_LANGUAGE)
  // A template Meta has moved to marketing is billed and ruled differently: not an order update any more.
  if (!template || template.status !== "approved" || template.category !== "utility") return { skip: "template_not_approved" } as const
  const business = await businessContact(db.dealerId)
  return {
    phoneNumberId: account.phoneNumberId!,
    token: decrypt(account.tokenEnc!, db.dealerId),
    to: decrypt(row.recipientEnc, db.dealerId),
    template: { name: template.name, language: template.language, parameters: templateParameters(update, order, business?.name ?? "") },
  } as const
}

async function record(db: ScopedDb, row: Row, result: SendResult, now: Date): Promise<Outcome> {
  const mine = eq(notifications.id, row.id)
  switch (result.kind) {
    case "sent":
      await db.notifications.update({ status: "sent", sentAt: now, providerRefEnc: encrypt(result.messageId, db.dealerId), providerRefHash: messageRefHash(result.messageId), error: null, errorCode: null }, mine)
      return "sent"
    case "retry": {
      if (row.attempts >= MAX_ATTEMPTS) {
        await db.notifications.update({ status: "failed", error: "rate_limited", errorCode: result.code }, mine)
        return "failed"
      }
      const wait = RETRY_MINUTES[Math.min(row.attempts, RETRY_MINUTES.length) - 1] ?? 1
      await db.notifications.update({ status: "pending", claimedAt: null, nextAttemptAt: new Date(now.getTime() + wait * 60_000), error: "rate_limited", errorCode: result.code }, mine)
      return "retry"
    }
    case "failed":
      await db.notifications.update({ status: "failed", error: "refused", errorCode: result.code }, mine)
      if (result.account) await pauseAccount(db, result.code)
      return "failed"
    case "unknown":
      await db.notifications.update({ status: "unknown", error: "no_answer" }, mine)
      return "unknown"
  }
}

/** Claims and sends one queued row. Safe to call for the same row from two runs at once: only one claim succeeds. */
export async function sendOne(db: ScopedDb, id: string, now: Date): Promise<Outcome> {
  // The claim: only one run can move a row from pending to sending.
  const [row] = await db.notifications
    .update({ status: "sending", claimedAt: now, attempts: sql`${notifications.attempts} + 1` as unknown as number }, and(eq(notifications.id, id), eq(notifications.status, "pending"))!)
    .returning()
  if (!row) return "taken"
  let ready: Awaited<ReturnType<typeof prepare>>
  try {
    ready = await prepare(db, row as Row, now)
  } catch (error) {
    // Nothing has gone to Meta yet.
    console.error(`whatsapp update could not be prepared: ${safeErrorMessage(error)}`)
    await db.notifications.update({ status: "failed", error: "internal" }, eq(notifications.id, id))
    return "failed"
  }
  if ("skip" in ready) {
    await db.notifications.update({ status: "skipped", error: ready.skip }, eq(notifications.id, id))
    return "skipped"
  }
  // If saving the result fails after this, the row stays "sending" and later becomes "unknown". It is not sent again.
  return record(db, row as Row, await sendTemplate(ready.phoneNumberId, ready.token, ready.to, ready.template), now)
}

export async function sendDueUpdates(now = new Date(), clock: () => number = Date.now): Promise<string> {
  if (!whatsappSendingEnabled()) return "sending is off"
  const started = clock()
  await tidyMessages(now)
  const counts: Partial<Record<Outcome, number>> = {}
  let total = 0
  for (const dealerId of await dealersWithDueMessages(now, PER_RUN)) {
    try {
      const db = scopedDb(dealerId)
      const due = await db.notifications.select(and(eq(notifications.channel, "whatsapp"), eq(notifications.status, "pending"), lte(notifications.nextAttemptAt, now))!, { orderBy: [asc(notifications.createdAt)], limit: PER_BUSINESS })
      for (const row of due) {
        if (total >= PER_RUN || clock() - started > BUDGET_MS) break
        const outcome = await sendOne(db, row.id, now)
        counts[outcome] = (counts[outcome] ?? 0) + 1
        total++
        // An account-wide refusal paused the business: leave its other messages queued.
        if (outcome === "failed" && !(await sendingAccount(db))) break
      }
    } catch (error) {
      console.error(`whatsapp sending failed for one business: ${safeErrorMessage(error)}`)
      countMetric("whatsapp_send_failed")
    }
  }
  return total === 0 ? "nothing to send" : Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ")
}

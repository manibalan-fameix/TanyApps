/**
 * Sends queued emails. Each one is tried right after it is queued (lib/email/queue.ts), and the send-email job (every minute) picks
 * up whatever is left. A row is claimed before it is sent and is never sent twice: a send with no clear answer becomes "unknown".
 */
import { and, asc, eq, lt, lte, sql } from "drizzle-orm"

import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { decrypt } from "../crypto"
import { unscopedDb } from "../db/client"
import { notifications } from "../db/schema"
import { scopedDb, type ScopedDb } from "../db/scoped"
import { emailSendingEnabled } from "./config"
import { prepareEmail } from "./kinds"
import { type EmailSendResult, emailProvider } from "./provider"
import { renderEmail } from "./render"
import { isSuppressed, suppress } from "./suppressions"

export const MAX_ATTEMPTS = 5
const RETRY_MINUTES = [1, 2, 5, 15]
const PER_RUN = 50
/** No new send starts after this, so a run ends well inside the cron call's 25 seconds. */
const BUDGET_MS = 12_000
/** A row left "sending" this long belongs to a run that died: nobody knows whether it went, so it is not sent again. */
export const STUCK_SENDING_MS = 5 * 60_000
/** Email records are kept this long, like WhatsApp messages (lib/whatsapp/lookup.ts). */
const RETENTION_DAYS = 90

export type EmailOutcome = "sent" | "retry" | "failed" | "unknown" | "skipped" | "taken"

const email = eq(notifications.channel, "email")
type Row = typeof notifications.$inferSelect

async function record(db: ScopedDb, row: Row, result: EmailSendResult, now: Date): Promise<EmailOutcome> {
  const mine = eq(notifications.id, row.id)
  switch (result.kind) {
    case "sent":
      await db.notifications.update({ status: "sent", sentAt: now, providerRef: result.messageId, error: null }, mine)
      countMetric("email_sent", { kind: row.template })
      return "sent"
    case "retry": {
      if (row.attempts >= MAX_ATTEMPTS) {
        await db.notifications.update({ status: "failed", error: result.code }, mine)
        return "failed"
      }
      const wait = RETRY_MINUTES[Math.min(row.attempts, RETRY_MINUTES.length) - 1] ?? 1
      await db.notifications.update({ status: "pending", claimedAt: null, nextAttemptAt: new Date(now.getTime() + wait * 60_000), error: result.code }, mine)
      return "retry"
    }
    case "suppressed":
      // The provider has this address on its own list: put it on ours too, so no shop queues it again.
      await suppress(row.recipientHash, "hard_bounce", "cloudflare")
      await db.notifications.update({ status: "skipped", error: "suppressed" }, mine)
      return "skipped"
    case "failed":
      await db.notifications.update({ status: "failed", error: result.code }, mine)
      countMetric("email_failed", { kind: row.template, code: result.code })
      return "failed"
    case "unknown":
      await db.notifications.update({ status: "unknown", error: result.code }, mine)
      return "unknown"
  }
}

/** Claims and sends one queued email. Safe to call for the same row from two places at once: only one claim succeeds. */
export async function sendOneEmail(dealerId: string, id: string, now = new Date()): Promise<EmailOutcome> {
  if (!emailSendingEnabled()) return "skipped"
  const db = scopedDb(dealerId)
  const [row] = await db.notifications
    .update({ status: "sending", claimedAt: now, attempts: sql`${notifications.attempts} + 1` as unknown as number }, and(eq(notifications.id, id), email, eq(notifications.status, "pending"), lte(notifications.nextAttemptAt, now))!)
    .returning()
  if (!row) return "taken"
  const skip = async (reason: string) => {
    await db.notifications.update({ status: "skipped", error: reason }, eq(notifications.id, id))
    return "skipped" as const
  }
  let outgoing
  try {
    if (await isSuppressed(row.recipientHash)) return skip("suppressed")
    const ready = await prepareEmail(db, row as Row, now)
    if ("skip" in ready) return skip(ready.skip)
    const rendered = await renderEmail(ready.template, ready.props)
    outgoing = { ...rendered, from: ready.from, replyTo: ready.replyTo, to: decrypt(row.recipientEnc, dealerId) }
  } catch (error) {
    // Nothing has gone to the provider yet.
    console.error(`email could not be prepared: ${safeErrorMessage(error)}`)
    await db.notifications.update({ status: "failed", error: "internal" }, eq(notifications.id, id))
    return "failed"
  }
  // If saving the result fails after this, the row stays "sending" and later becomes "unknown". It is not sent again.
  return record(db, row as Row, await emailProvider().send(outgoing), now)
}

/** Interrupted sends become "unknown"; out-of-date ones are dropped. */
async function tidy(now: Date): Promise<void> {
  await unscopedDb
    .update(notifications)
    .set({ status: "unknown", error: "interrupted" })
    .where(and(email, eq(notifications.status, "sending"), lt(notifications.claimedAt, new Date(now.getTime() - STUCK_SENDING_MS))))
  await unscopedDb
    .update(notifications)
    .set({ status: "skipped", error: "expired" })
    .where(and(email, eq(notifications.status, "pending"), lt(notifications.expiresAt, now)))
  await unscopedDb.delete(notifications).where(and(email, lt(notifications.createdAt, new Date(now.getTime() - RETENTION_DAYS * 86_400_000))))
}

/** Every due email, oldest first, a few shops at a time. Run by the send-email job. */
export async function sendDueEmails(now = new Date(), clock: () => number = Date.now): Promise<string> {
  if (!emailSendingEnabled()) return "sending is off"
  const started = clock()
  await tidy(now)
  const due = await unscopedDb
    .select({ id: notifications.id, dealerId: notifications.dealerId })
    .from(notifications)
    .where(and(email, eq(notifications.status, "pending"), lte(notifications.nextAttemptAt, now)))
    .orderBy(asc(notifications.nextAttemptAt))
    .limit(PER_RUN)
  const counts: Partial<Record<EmailOutcome, number>> = {}
  for (const row of due) {
    if (clock() - started > BUDGET_MS) break
    try {
      const outcome = await sendOneEmail(row.dealerId, row.id, now)
      counts[outcome] = (counts[outcome] ?? 0) + 1
    } catch (error) {
      console.error(`email sending failed: ${safeErrorMessage(error)}`)
      countMetric("email_send_failed")
    }
  }
  return due.length === 0 ? "nothing to send" : Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ")
}

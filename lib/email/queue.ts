/**
 * Puts an email in the outbox (the notifications table, channel "email") and asks for it to go out right away. If that first try
 * can't happen, the send-email job picks it up within a minute.
 *
 * The address is sealed under the shop's key (recipient_enc) with a keyed hash beside it; the payload holds only what the email
 * needs to be rebuilt at send time, never an address, and never a secret in the clear (seal those with encrypt(…, dealerId)).
 */
import { after } from "next/server"

import { countMetric } from "../core/metrics"
import { safeErrorMessage } from "../core/safe-error"
import { encrypt } from "../crypto"
import { notifications } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { emailHash, normalizeEmail } from "./address"
import { emailSendingEnabled } from "./config"
import type { EmailKind } from "./kinds"

export type QueueEmail = {
  kind: EmailKind
  to: string
  recipientType: "customer" | "staff"
  /** Rebuilds the email at send time (lib/email/kinds.ts). No addresses. */
  payload?: Record<string, unknown>
  /** One email per shop per key, e.g. invite:<id>. A second queue with the same key does nothing. */
  dedupeKey?: string
  /** After this it is out of date and is not sent. */
  expiresAt?: Date
}

export type Queued = { ok: true; id: string } | { ok: false; reason: "sending_off" | "bad_address" | "duplicate" }

export async function queueEmail(dealerId: string, email: QueueEmail): Promise<Queued> {
  if (!emailSendingEnabled()) return { ok: false, reason: "sending_off" }
  const to = normalizeEmail(email.to)
  if (!to) return { ok: false, reason: "bad_address" }
  const [row] = await scopedDb(dealerId)
    .notifications.insert({
      event: email.kind,
      recipientType: email.recipientType,
      recipientEnc: encrypt(to, dealerId),
      recipientHash: emailHash(to),
      channel: "email",
      template: email.kind,
      payload: email.payload ?? {},
      dedupeKey: email.dedupeKey ?? null,
      expiresAt: email.expiresAt ?? null,
    })
    .onConflictDoNothing({ target: [notifications.dealerId, notifications.dedupeKey] })
    .returning({ id: notifications.id })
  if (!row) return { ok: false, reason: "duplicate" }
  sendEmailSoon(dealerId, row.id)
  return { ok: true, id: row.id }
}

/** Queues and sends without ever failing the caller: an email must not break the thing it is about. */
export async function queueEmailSafely(dealerId: string, email: QueueEmail): Promise<boolean> {
  try {
    return (await queueEmail(dealerId, email)).ok
  } catch (error) {
    console.error(`email not queued: ${safeErrorMessage(error)}`)
    countMetric("email_queue_failed", { kind: email.kind })
    return false
  }
}

/** Sends one queued email after the response has gone. The job retries anything this misses. */
export function sendEmailSoon(dealerId: string, id: string): void {
  const run = async () => {
    const { sendOneEmail } = await import("./sender")
    await sendOneEmail(dealerId, id).catch((error) => console.error(`email not sent now, the job will retry: ${safeErrorMessage(error)}`))
  }
  try {
    after(run)
  } catch {
    void run() // outside a request (scripts, tests)
  }
}

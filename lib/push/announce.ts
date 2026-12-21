/** Sends one alert to every phone and computer of a business, once. Shared by new orders and new leads. */
import { and, eq, exists, notExists, sql, type SQL } from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"

import { countMetric } from "../core/metrics"
import { encrypt } from "../crypto"
import { unscopedDb } from "../db/client"
import { notifications, pushDevices } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { dropDevices, shopDevices } from "./devices"
import type { PushPayload } from "./message"
import { type PushResult, sendPush } from "./web-push"

/** Later than this the shop has seen it, or will when it next opens Tany. */
export const PUSH_WINDOW_MS = 15 * 60_000
/** How long a push service keeps the alert for a phone that is off. */
const TTL_SECONDS = 4 * 3600

export type Deps = { fetcher?: typeof fetch; wait?: (ms: number) => Promise<void> }
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

type Kind = "order" | "lead"
const keyPrefix = (kind: Kind) => `push:new_${kind}:`

/** Sends to every device of the shop, trying a busy push service once more. Addresses that are gone are forgotten. */
async function sendToShop(dealerId: string, payload: object, topic: string, { fetcher, wait = pause }: Deps): Promise<PushResult[]> {
  const devices = await shopDevices(dealerId)
  const results = await Promise.all(
    devices.map(async (d) => {
      const send = () => sendPush(d, payload, { ttlSeconds: TTL_SECONDS, topic }, fetcher)
      const first = await send()
      if (first !== "busy") return first
      await wait(1_500)
      return send()
    }),
  )
  await dropDevices(dealerId, devices.filter((_, i) => results[i] === "gone").map((d) => d.id))
  return results
}

export async function announceOnce(dealerId: string, kind: Kind, id: string, payload: PushPayload, now: Date, deps: Deps): Promise<string> {
  const db = scopedDb(dealerId)
  // Claimed first, so something reported twice (the customer's browser and the gateway's webhook) is announced once.
  const [claim] = await db.notifications
    .insert({
      event: `${kind}.new`, recipientType: "staff", recipientEnc: encrypt("team", dealerId), recipientHash: "team",
      channel: "push", template: `new_${kind}`, status: "sending", attempts: 1, claimedAt: now, dedupeKey: `${keyPrefix(kind)}${id}`,
    })
    .onConflictDoNothing({ target: [notifications.dealerId, notifications.dedupeKey] })
    .returning({ id: notifications.id })
  if (!claim) return "already sent"
  const mine = eq(notifications.id, claim.id)
  let results: PushResult[] = []
  try {
    results = await sendToShop(dealerId, payload, id.replaceAll("-", ""), deps)
  } catch (error) {
    await db.notifications.delete(mine)
    throw error
  }
  const sent = results.filter((r) => r === "sent").length
  countMetric(`${kind}_push`, { result: sent ? "sent" : (results[0] ?? "none") })
  if (sent) await db.notifications.update({ status: "sent", sentAt: now }, mine)
  // Nobody heard, but somebody still can: give the claim back for the next run.
  else if (results.includes("busy")) await db.notifications.delete(mine)
  else await db.notifications.update({ status: "failed", error: results[0] ?? "no_device" }, mine)
  return `${sent} of ${results.length} sent`
}

/** For the sweep: the row's shop asked for alerts, and was not told about this row yet. */
export const notAnnounced = (kind: Kind, table: { id: PgColumn; dealerId: PgColumn }): SQL =>
  and(
    exists(unscopedDb.select({ one: sql`1` }).from(pushDevices).where(eq(pushDevices.dealerId, table.dealerId))),
    notExists(unscopedDb.select({ one: sql`1` }).from(notifications).where(and(eq(notifications.dealerId, table.dealerId), eq(notifications.dedupeKey, sql`${keyPrefix(kind)}::text || ${table.id}::text`)))),
  )!

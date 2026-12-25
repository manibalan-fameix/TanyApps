import { and, desc, eq, inArray, ne } from "drizzle-orm"

import { encryptJson, tryDecrypt } from "../crypto"
import { blindIndex } from "../crypto/blind-index"
import { unscopedDb } from "../db/client"
import { pushDevices } from "../db/schema"
import { scopedDb } from "../db/scoped"
import type { PushSubscriptionKeys } from "./web-push"

/** More than anyone uses. The ones seen longest ago make room. */
const MAX_PER_PERSON = 10

/** The database has no migration 0063 yet. */
export const pushTableMissing = (error: unknown) => ((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code) === "42P01"

const hash = (endpoint: string) => blindIndex("push_endpoint", endpoint)

/** Turns alerts on for this browser, or confirms it. */
export async function saveDevice(dealerId: string, userId: string, sub: PushSubscriptionKeys): Promise<void> {
  const db = scopedDb(dealerId)
  const endpointHash = hash(sub.endpoint)
  const values = { userId, subscriptionEnc: encryptJson(sub, dealerId), seenAt: new Date() }
  await forgetOthers(sub.endpoint, userId)
  await db.pushDevices.insert({ ...values, endpointHash }).onConflictDoUpdate({ target: [pushDevices.dealerId, pushDevices.endpointHash], set: values })
  const mine = await db.pushDevices.select(eq(pushDevices.userId, userId), { orderBy: [desc(pushDevices.seenAt)] })
  const extra = mine.slice(MAX_PER_PERSON).map((d) => d.id)
  if (extra.length) await db.pushDevices.delete(inArray(pushDevices.id, extra))
}

export const deviceIsOn = async (dealerId: string, userId: string, endpoint: string): Promise<boolean> =>
  (await scopedDb(dealerId).pushDevices.count(and(eq(pushDevices.userId, userId), eq(pushDevices.endpointHash, hash(endpoint))))) > 0

export async function removeDevice(dealerId: string, userId: string, endpoint: string): Promise<void> {
  await scopedDb(dealerId).pushDevices.delete(and(eq(pushDevices.userId, userId), eq(pushDevices.endpointHash, hash(endpoint)))!)
}

/** One browser speaks for one person: whoever used it before stops getting alerts on it, for every shop. */
export async function forgetOthers(endpoint: string, userId: string): Promise<void> {
  await unscopedDb.delete(pushDevices).where(and(eq(pushDevices.endpointHash, hash(endpoint)), ne(pushDevices.userId, userId)))
}

/** Signing out: this person's alerts stop on this browser, for every shop they belong to. */
export async function forgetBrowser(endpoint: string, userId: string): Promise<void> {
  await unscopedDb.delete(pushDevices).where(and(eq(pushDevices.endpointHash, hash(endpoint)), eq(pushDevices.userId, userId)))
}

export type Device = PushSubscriptionKeys & { id: string }

/** Everywhere a shop's orders are announced. */
export async function shopDevices(dealerId: string): Promise<Device[]> {
  const rows = await scopedDb(dealerId).pushDevices.select()
  return rows.flatMap((r) => {
    const text = tryDecrypt(r.subscriptionEnc, dealerId)
    return text ? [{ id: r.id, ...(JSON.parse(text) as PushSubscriptionKeys) }] : []
  })
}

export async function dropDevices(dealerId: string, ids: string[]): Promise<void> {
  if (ids.length) await scopedDb(dealerId).pushDevices.delete(inArray(pushDevices.id, ids))
}

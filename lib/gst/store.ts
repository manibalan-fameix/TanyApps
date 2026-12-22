/**
 * Where a business's GST record lives, and how it is protected (DPDP Act 2023 "reasonable security safeguards").
 *
 * - The record can name a person and their home: a proprietor's GST address is often where they live. So it is never stored
 *   readable. It is encrypted (AES-256-GCM) under the business's own key, inside `dealers.profile.gst.sealed`; a copied or mixed-up
 *   row cannot be read with another business's key.
 * - It is used only to fill in the owner's details and, later, their invoices. It is never shown on the storefront.
 * - Only the owner sees it (Settings → GST details). The Tany team sees the GST number alone, for billing. Saving, refreshing, deleting and viewing it are written to the security audit,
 *   without the GST number itself.
 * - The owner can delete it at any time; it also goes when the business is deleted.
 */
import { cookies } from "next/headers"
import { sql, eq } from "drizzle-orm"

import { decryptJson, encryptJson } from "../crypto"
import { unscopedDb } from "../db/client"
import { dealers } from "../db/schema"
import { EMPTY_GST_RECORD, type GstRecord } from "./gstin"

/**
 * The GST number itself is public register data and Tany needs it to bill the business, so it is kept readable beside the seal
 * (the Tany team sees it in super admin). Everything else (names, addresses, tax office) is only inside `sealed`.
 */
export type SealedGst = { gstin: string; sealed: string; savedAt: string }

export const sealGst = (record: GstRecord, dealerId: string): SealedGst => ({
  gstin: record.gstin,
  sealed: encryptJson(record, dealerId),
  savedAt: new Date().toISOString(),
})

/** The business's GST record, or null when it has none or it cannot be read under this business's key. */
export function readGst(dealer: { id: string; profile: Record<string, unknown> | null }): GstRecord | null {
  const stored = dealer.profile?.gst as Partial<SealedGst> | undefined
  if (!stored?.sealed) return null
  try {
    const record = { ...EMPTY_GST_RECORD, ...decryptJson<Partial<GstRecord>>(stored.sealed, dealer.id) }
    return record.gstin ? record : null
  } catch {
    return null
  }
}

/** The business's GST number without opening the sealed record: for the Tany team and billing. Empty when it has none. */
export function readGstin(profile: Record<string, unknown> | null | undefined): string {
  const gstin = (profile?.gst as Partial<SealedGst> | undefined)?.gstin
  return typeof gstin === "string" ? gstin : ""
}

/** Writes only the `gst` key, so the storefront words and home page layout saved beside it are never overwritten. */
export async function saveGst(dealerId: string, record: GstRecord): Promise<void> {
  const value = JSON.stringify(sealGst(record, dealerId))
  await unscopedDb
    .update(dealers)
    .set({ profile: sql`coalesce(${dealers.profile}, '{}'::jsonb) || jsonb_build_object('gst', ${value}::jsonb)` })
    .where(eq(dealers.id, dealerId))
}

export async function deleteGst(dealerId: string): Promise<void> {
  await unscopedDb.update(dealers).set({ profile: sql`${dealers.profile} - 'gst'` }).where(eq(dealers.id, dealerId))
}

// ---------- held during signup ----------

/**
 * The business does not exist yet when the owner looks their GST number up, so the record waits in an encrypted, script-proof
 * cookie for that signed-in person. Signup saves what is held here, never GST details sent by the browser.
 */
const COOKIE = "tany-gst-pending"
const MAX_AGE_S = 2 * 60 * 60
type Held = { u: string; e: number; record: GstRecord }

export async function holdGst(userId: string, record: GstRecord): Promise<void> {
  const seal = (r: GstRecord) => encryptJson({ u: userId, e: Date.now() + MAX_AGE_S * 1000, record: r } satisfies Held)
  // A cookie holds about 4 KB: a business with many branches keeps its first other addresses only.
  let value = seal(record)
  for (let keep = record.otherAddresses.length - 1; value.length > 3800 && keep >= 0; keep--)
    value = seal({ ...record, otherAddresses: record.otherAddresses.slice(0, keep) })
  if (value.length > 3800) return
  ;(await cookies()).set(COOKIE, value, { httpOnly: true, sameSite: "lax", path: "/", maxAge: MAX_AGE_S, secure: process.env.NODE_ENV === "production" })
}

export async function heldGst(userId: string, gstin: string): Promise<GstRecord | null> {
  const value = (await cookies()).get(COOKIE)?.value
  if (!value) return null
  try {
    const held = decryptJson<Held>(value)
    return held.u === userId && held.e > Date.now() && held.record.gstin === gstin ? held.record : null
  } catch {
    return null
  }
}

export async function clearHeldGst(): Promise<void> {
  ;(await cookies()).delete(COOKIE)
}

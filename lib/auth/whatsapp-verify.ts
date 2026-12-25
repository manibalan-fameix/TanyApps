/**
 * "Verify with WhatsApp": a customer proves their number by SENDING one WhatsApp message, so nobody pays for a code (Meta does not
 * charge for messages customers send to a business). Server only.
 *
 * 1. The sign-in page asks for a short code (`K7QX-2M9P`). It gets the code, the number to send it to (the shop's own connected
 *    number, or Tany's) and a signed challenge only this browser holds. The code alone is not enough to sign in: it is printed in
 *    the message, so the challenge is what collects the result.
 * 2. The customer sends the code from WhatsApp. The webhook of the number it reached (lib/whatsapp/webhook.ts for a shop's number;
 *    /api/internal/phone-verify for Tany's, called by the WhatsApp service) finds the code and records the sender's number.
 * 3. The page, checking every few seconds with its challenge, gets a proof for this one shop and signs in as usual.
 *
 * Stored: a keyed hash of the code, and once the message arrives the number sealed with the shop's key. Five minutes, used once.
 */
import { createHmac, randomInt } from "node:crypto"

import { and, eq, gt, isNull, lt } from "drizzle-orm"
import { SignJWT, jwtVerify } from "jose"

import { decrypt, encrypt } from "../crypto"
import { normalizePhone } from "../crypto/blind-index"
import { unscopedDb } from "../db/client"
import { phoneVerifications } from "../db/schema"
import { customerProof } from "./whatsapp-otp"

export const VERIFY_TTL_MS = 5 * 60_000
// No 0/O, 1/I/L: the code is read off a screen and may be typed by hand.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
const CODE_IN_TEXT = /\b([A-HJ-NP-Z2-9]{4})[\s-]?([A-HJ-NP-Z2-9]{4})\b/

export type VerifyVia = "shop" | "tany"

function secret(label: string): Buffer {
  const root = process.env.AUTH_SECRET?.trim()
  if (!root) throw new Error("AUTH_SECRET is not set")
  return createHmac("sha256", root).update(`tany-whatsapp-verify:${label}:v1`).digest()
}

const hashCode = (code: string) => createHmac("sha256", secret("code")).update(code).digest("base64url")

/** Eight letters and digits, shown as two groups of four. */
export function newCode(): string {
  let code = ""
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(0, ALPHABET.length)]
  return code
}
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`

/** The code in a customer's message, however they spaced or cased it. */
export function codeInText(text: string): string | null {
  const m = CODE_IN_TEXT.exec(text.toUpperCase())
  return m ? m[1] + m[2] : null
}

/** What the customer's WhatsApp opens with, ready to send. */
export const messageFor = (shopName: string, code: string) => `Verify my number for ${shopName.slice(0, 60)}: ${showCode(code)}`

/** wa.me link to the number, with the message typed in. */
export const whatsappLink = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`

export type Started = { code: string; challenge: string; expiresAt: Date }

/** A new code for this shop's sign-in page. */
export async function startVerification(dealerId: string, via: VerifyVia, now = new Date()): Promise<Started> {
  // Old rows go as new ones are made (as with shop-computer pairings), so the table stays a few minutes deep.
  await unscopedDb.delete(phoneVerifications).where(lt(phoneVerifications.expiresAt, new Date(now.getTime() - 60 * 60_000)))
  const code = newCode()
  const expiresAt = new Date(now.getTime() + VERIFY_TTL_MS)
  const [row] = await unscopedDb.insert(phoneVerifications).values({ dealerId, codeHash: hashCode(code), via, expiresAt, createdAt: now }).returning({ id: phoneVerifications.id })
  const challenge = await new SignJWT({ id: row.id, scope: dealerId })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("wa-verify")
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secret("challenge"))
  return { code, challenge, expiresAt }
}

export type Arrived = { matched: false } | { matched: true; ok: boolean; dealerId: string; reply: string }

/**
 * A WhatsApp message reached a number. `dealerId` is the shop whose number it reached, or null for Tany's own number. When it
 * carries a live code meant for that number, the sender's number is recorded and `reply` says what to answer them (free: the
 * customer just wrote). Anything else is `matched: false` and goes on to the shop's chats and bot as before.
 */
export async function messageArrived(input: { from: string; text: string; dealerId: string | null }, now = new Date()): Promise<Arrived> {
  const code = codeInText(input.text)
  if (!code) return { matched: false }
  const [row] = await unscopedDb
    .select()
    .from(phoneVerifications)
    .where(and(eq(phoneVerifications.codeHash, hashCode(code)), isNull(phoneVerifications.verifiedAt), gt(phoneVerifications.expiresAt, now))!)
    .limit(1)
  // A code for the other number (a shop's code sent to Tany, or to another shop) is no code here.
  if (!row || (input.dealerId === null ? row.via !== "tany" : row.via !== "shop" || row.dealerId !== input.dealerId)) return { matched: false }
  const phone = normalizePhone(input.from)
  if (!phone) return { matched: true, ok: false, dealerId: row.dealerId, reply: "Sorry, only Indian (+91) mobile numbers can sign in." }
  await unscopedDb.update(phoneVerifications).set({ phoneEnc: encrypt(phone, row.dealerId), verifiedAt: now }).where(and(eq(phoneVerifications.id, row.id), isNull(phoneVerifications.verifiedAt))!)
  return { matched: true, ok: true, dealerId: row.dealerId, reply: "Thanks, your number is verified. Go back to the page you were signing in on to continue. If you did not just try to sign in, ignore this message." }
}

export type Collected = { state: "pending" } | { state: "expired" } | { state: "verified"; proof: string }

/** The page asking whether its message has arrived. A verified number becomes a sign-in proof for this shop, once. */
export async function collectVerification(challenge: unknown, dealerId: string, now = new Date()): Promise<Collected> {
  if (typeof challenge !== "string" || challenge.length < 20 || challenge.length > 2000) return { state: "expired" }
  let id = ""
  try {
    const { payload } = await jwtVerify(challenge, secret("challenge"), { algorithms: ["HS256"], audience: "wa-verify" })
    if (payload.scope !== dealerId || typeof payload.id !== "string") return { state: "expired" }
    id = payload.id
  } catch {
    return { state: "expired" }
  }
  const [row] = await unscopedDb.select().from(phoneVerifications).where(eq(phoneVerifications.id, id)).limit(1)
  if (!row || row.dealerId !== dealerId) return { state: "expired" }
  if (!row.verifiedAt || !row.phoneEnc) return row.expiresAt > now ? { state: "pending" } : { state: "expired" }
  // Used once: whoever deletes the row is the one who signs in.
  const [taken] = await unscopedDb.delete(phoneVerifications).where(eq(phoneVerifications.id, row.id)).returning({ id: phoneVerifications.id })
  if (!taken) return { state: "expired" }
  return { state: "verified", proof: await customerProof(decrypt(row.phoneEnc, dealerId), dealerId) }
}

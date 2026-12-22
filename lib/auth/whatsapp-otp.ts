/**
 * One-time codes for vendors (sign-in, confirming a business number, connecting a shop computer). They go out on WhatsApp only,
 * through Tany's messaging service, which holds the WhatsApp number, its token and the approved Authentication template. There is no
 * SMS fallback. Server only.
 *
 * Nothing is stored: the browser holds a signed "challenge" with a keyed hash of the code, which it can neither read nor change.
 * The shared rate limiter counts the tries and makes each challenge single-use. A right code becomes a short signed "proof" of the
 * number, usable only for the purpose it was asked for.
 */
import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto"

import { SignJWT, jwtVerify } from "jose"

import { countMetric } from "../core/metrics"
import { rateLimit } from "../core/rate-limit"
import { demoCode } from "./demo-otp"
import { isOtpBlocked } from "./otp-access"
import { deliverSignInCode, signInCodeWorkspace } from "../whatsapp/workspace"

/**
 * login: vendor sign-in. number: a business's contact number. pair: connecting a shop computer. customer: a shop's customer signing
 * in, with the code sent from the shop's own WhatsApp number (Growth and up); its challenge and proof name that one shop.
 */
export type OtpPurpose = "login" | "number" | "pair" | "customer"
const PURPOSES: readonly OtpPurpose[] = ["login", "number", "pair", "customer"]

export const OTP_TTL_MS = 5 * 60_000
const PROOF_TTL_S = 5 * 60
const MAX_TRIES = 5
const BLOCKED = "WhatsApp codes are turned off for this number. Please contact Tany."

/** Indian mobile, 10 digits or already +91, to E.164. Null for anything else, so codes cannot be sent abroad. */
export function indianMobile(raw: unknown): string | null {
  const m = typeof raw === "string" ? /^(?:\+91)?([6-9][0-9]{9})$/.exec(raw.trim()) : null
  return m ? `+91${m[1]}` : null
}

function secret(label: string): Buffer {
  const root = process.env.AUTH_SECRET?.trim()
  if (!root) throw new Error("AUTH_SECRET is not set")
  return createHmac("sha256", root).update(`tany-whatsapp-otp:${label}:v1`).digest()
}

// `scope` (the shop, for customer codes) is added only when there is one, so vendor codes hash exactly as before.
const codeHash = (id: string, phone: string, purpose: OtpPurpose, code: string, scope = "") =>
  createHmac("sha256", secret("code")).update(`${id}|${phone}|${purpose}|${code}${scope ? `|${scope}` : ""}`).digest("base64url")

const sign = (kind: "challenge" | "proof", claims: Record<string, unknown>, seconds: number) =>
  new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setAudience(kind).setExpirationTime(Math.floor(Date.now() / 1000) + seconds).sign(secret(kind))

async function open(kind: "challenge" | "proof", token: unknown) {
  if (typeof token !== "string" || token.length < 20 || token.length > 2000) return null
  try {
    const { payload } = await jwtVerify(token, secret(kind), { algorithms: ["HS256"], audience: kind })
    const phone = indianMobile(payload.phone)
    const purpose = PURPOSES.find((p) => p === payload.purpose)
    const scope = typeof payload.scope === "string" ? payload.scope : ""
    return phone && purpose ? { phone, purpose, scope, payload } : null
  } catch {
    return null
  }
}

export type SendOtpResult = { ok: true; challenge: string; /** Local development without WhatsApp settings. */ local?: true; /** A demo number: its fixed code is already known, nothing was sent. */ demo?: true } | { ok: false; error: string }

/** Sends a new code. `ip` limits how many numbers one connection can message. */
export async function sendOtp(rawPhone: unknown, purpose: OtpPurpose, ip: string, deliver: typeof deliverSignInCode = deliverSignInCode): Promise<SendOtpResult> {
  const phone = indianMobile(rawPhone)
  if (!phone) return { ok: false, error: "Enter a valid 10-digit mobile number." }
  const fixed = demoCode(phone)
  // A demo number never gets a real message.
  const sender = fixed ? null : signInCodeWorkspace()
  const local = !sender && process.env.NODE_ENV === "development"
  if (!sender && !local) {
    console.error("whatsapp otp: WHATSAPP_OTP_BUSINESS_ID, TANY_MESSAGING_API_URL or MESSAGING_SERVICE_SECRET is missing")
    countMetric("whatsapp_otp", { result: "not_configured" })
    return { ok: false, error: "WhatsApp codes are not set up yet. Please use another way to sign in, or contact Tany." }
  }
  const closed = { failClosed: true }
  if (!(await rateLimit(`wa-otp-ip:${ip}`, 30, 60 * 60_000, closed))) return { ok: false, error: "Too many codes requested. Try again later." }
  if (!(await rateLimit(`wa-otp-phone:${phone}`, 5, 15 * 60_000, closed))) return { ok: false, error: "Too many codes sent to this number. Try again in 15 minutes." }
  if (!(await rateLimit(`wa-otp-gap:${phone}`, 1, 25_000, closed))) return { ok: false, error: "Please wait a few seconds before asking for another code." }

  if (await isOtpBlocked(phone)) return { ok: false, error: BLOCKED }

  const code = fixed ?? String(randomInt(0, 1_000_000)).padStart(6, "0")
  const id = randomUUID()
  const challenge = await sign("challenge", { id, phone, purpose, hash: codeHash(id, phone, purpose, code) }, OTP_TTL_MS / 1000)
  if (fixed) return { ok: true, challenge, demo: true }
  if (!sender) {
    console.info(`[local only] WhatsApp code for ${phone}: ${code}`)
    return { ok: true, challenge, local: true }
  }
  const problem = await deliver(sender, phone, code)
  countMetric("whatsapp_otp", { result: problem ? "failed" : "sent", purpose })
  if (!problem) return { ok: true, challenge }
  // Never the mobile number or the code.
  console.error(`whatsapp otp not sent: ${problem}`)
  return { ok: false, error: "We could not send the code on WhatsApp. Check that this number uses WhatsApp, then try again." }
}

export type CheckOtpResult = { ok: true; proof: string } | { ok: false; error: string }

/** Checks the typed code. Five tries per code, and a code works once. */
export async function checkOtp(challenge: unknown, code: unknown): Promise<CheckOtpResult> {
  const opened = await open("challenge", challenge)
  const { id, hash } = opened?.payload ?? {}
  if (!opened || typeof id !== "string" || typeof hash !== "string") return { ok: false, error: "This code has expired. Ask for a new one." }
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return { ok: false, error: "Enter the 6-digit code." }
  const closed = { failClosed: true }
  if (!(await rateLimit(`wa-otp-try:${id}`, MAX_TRIES, OTP_TTL_MS * 2, closed))) return { ok: false, error: "Too many wrong tries. Ask for a new code." }
  const expected = Buffer.from(hash)
  const given = Buffer.from(codeHash(id, opened.phone, opened.purpose, code, opened.scope))
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, error: "That code is not right. Check it and try again." }
  if (!(await rateLimit(`wa-otp-used:${id}`, 1, OTP_TTL_MS * 2, closed))) return { ok: false, error: "This code was already used. Ask for a new one." }
  // Blocked while the code was on its way.
  if (await isOtpBlocked(opened.phone)) return { ok: false, error: BLOCKED }
  return { ok: true, proof: await sign("proof", { phone: opened.phone, purpose: opened.purpose, ...(opened.scope ? { scope: opened.scope } : {}) }, PROOF_TTL_S) }
}

/** The number a proof stands for (E.164), only when it was made for this purpose (and, for a customer code, this shop). */
export async function provenPhone(proof: unknown, purpose: OtpPurpose, scope = ""): Promise<string | null> {
  const opened = await open("proof", proof)
  return opened?.purpose === purpose && opened.scope === scope ? opened.phone : null
}

/** What the shop's WhatsApp did with a customer's code: sent, refused for this number, or not available (use SMS). */
export type CustomerCodeDelivery = "sent" | "failed" | "off"

/**
 * Sends a shop's customer a sign-in code from the shop's own WhatsApp number. Meta bills the shop, not Tany. The challenge names
 * the shop, so its proof signs in at that shop only. An "off" answer means the browser should fall back to an SMS code.
 */
export async function sendCustomerOtp(rawPhone: unknown, dealerId: string, ip: string, deliver: (phone: string, code: string) => Promise<CustomerCodeDelivery>): Promise<SendOtpResult & { off?: true }> {
  const phone = indianMobile(rawPhone)
  if (!phone) return { ok: false, error: "Enter a valid 10-digit mobile number." }
  const closed = { failClosed: true }
  if (!(await rateLimit(`wa-cotp-ip:${ip}`, 30, 60 * 60_000, closed))) return { ok: false, error: "Too many codes requested. Try again later." }
  if (!(await rateLimit(`wa-cotp-phone:${phone}`, 5, 15 * 60_000, closed))) return { ok: false, error: "Too many codes sent to this number. Try again in 15 minutes." }
  if (!(await rateLimit(`wa-cotp-gap:${phone}`, 1, 25_000, closed))) return { ok: false, error: "Please wait a few seconds before asking for another code." }
  // Each code is billed to the shop: a ceiling per shop keeps a flood of fake sign-ins from running up its Meta bill.
  if (!(await rateLimit(`wa-cotp-shop:${dealerId}`, 300, 60 * 60_000, closed))) return { ok: false, off: true, error: "WhatsApp codes are busy. Use an SMS code instead." }
  if (await isOtpBlocked(phone)) return { ok: false, error: BLOCKED }

  const fixed = demoCode(phone)
  const code = fixed ?? String(randomInt(0, 1_000_000)).padStart(6, "0")
  const id = randomUUID()
  const challenge = await sign("challenge", { id, phone, purpose: "customer", scope: dealerId, hash: codeHash(id, phone, "customer", code, dealerId) }, OTP_TTL_MS / 1000)
  if (fixed) return { ok: true, challenge, demo: true }
  const result = await deliver(phone, code)
  countMetric("whatsapp_otp", { result: result === "sent" ? "sent" : result === "off" ? "off" : "failed", purpose: "customer" })
  if (result === "sent") return { ok: true, challenge }
  if (result === "off") return { ok: false, off: true, error: "WhatsApp codes are not available for this shop right now. Use an SMS code instead." }
  return { ok: false, off: true, error: "We could not send the code on WhatsApp. Check that this number uses WhatsApp, or use an SMS code instead." }
}

/** A sign-in proof for a shop's customer whose number was proven another way (lib/auth/whatsapp-verify.ts: they sent us a message). */
export const customerProof = (phone: string, dealerId: string) => sign("proof", { phone, purpose: "customer", scope: dealerId }, PROOF_TTL_S)

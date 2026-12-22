import { createHash, createHmac, timingSafeEqual } from "node:crypto"

/**
 * Requests from the WhatsApp service to the vendor desk. The service signs a short-lived token with a key only these two
 * share (VENDOR_DESK_SECRET here, TANY_VENDOR_DESK_SECRET on the service). The token names this endpoint, expires within two minutes and carries a hash of
 * the exact body, so it cannot be reused for another request or replayed with a different number.
 *
 *   authorization: Bearer <base64url(JSON {aud, exp, body})>.<base64url(HMAC-SHA256(payload))>
 */
export const VENDOR_DESK_AUDIENCE = "tany-vendor-desk-v1"
/** The same signing, for the service telling Tany that a customer sent a "Verify with WhatsApp" code to Tany's number. */
export const PHONE_VERIFY_AUDIENCE = "tany-phone-verify-v1"
const MAX_LIFETIME_S = 120

const bodyHash = (body: string) => createHash("sha256").update(body).digest("base64url")

/** Builds a token; the WhatsApp service does the same. Exported for tests. */
export function vendorDeskToken(secret: string, body: string, now = Date.now(), audience = VENDOR_DESK_AUDIENCE): string {
  const payload = Buffer.from(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 60, body: bodyHash(body) })).toString("base64url")
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`
}

export function verifyVendorDeskToken(secret: string | undefined, header: string | null, body: string, now = Date.now(), audience = VENDOR_DESK_AUDIENCE): boolean {
  if (!secret || secret.length < 32 || !header) return false
  const token = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(header)
  if (!token) return false
  const [, payload, signature] = token
  const expected = createHmac("sha256", secret).update(payload).digest()
  const given = Buffer.from(signature, "base64url")
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { aud?: unknown; exp?: unknown; body?: unknown }
    const seconds = Math.floor(now / 1000)
    return claims.aud === audience && typeof claims.exp === "number" && claims.exp >= seconds && claims.exp <= seconds + MAX_LIFETIME_S && claims.body === bodyHash(body)
  } catch {
    return false
  }
}

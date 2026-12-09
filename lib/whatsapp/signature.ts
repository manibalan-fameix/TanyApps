/** Meta signs each webhook body with the app secret: `x-hub-signature-256: sha256=<hex>`. */
import { secretsMatch } from "../core/secure-compare"

export async function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!appSecret || !header || !/^sha256=[a-f0-9]{64}$/i.test(header)) return false
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody))
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
  return secretsMatch(header.slice(7).toLowerCase(), hex)
}

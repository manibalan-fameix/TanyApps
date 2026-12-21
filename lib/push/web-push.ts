/**
 * Web Push: wakes the Tany app on a phone or computer that asked for alerts, even when it is closed. The message is encrypted for that
 * one browser (RFC 8291), so Google, Apple, Mozilla and Microsoft carry it without being able to read it. VAPID (RFC 8292) proves it is from us.
 * Written with Web Crypto, which is the same in Node and on Cloudflare.
 */
import { SignJWT, importJWK } from "jose"

export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string }
/** `gone`: the browser gave the address up, forget it. `busy`: worth trying again. `refused`: our mistake, trying again cannot help. */
export type PushResult = "sent" | "gone" | "busy" | "refused"

type Bytes = Uint8Array<ArrayBuffer>
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url")
const bytes = (text: string): Bytes => new Uint8Array(Buffer.from(text, "base64url"))
const utf8 = (text: string): Bytes => new Uint8Array(new TextEncoder().encode(text))
const join = (...parts: Uint8Array[]): Bytes => new Uint8Array(Buffer.concat(parts))

export type VapidKeys = { publicKey: string; privateKey: string }

/** The key pair from the environment, or null when push is not set up here. */
export function vapidKeys(): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? ""
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? ""
  return bytes(publicKey).length === 65 && bytes(privateKey).length === 32 ? { publicKey, privateKey } : null
}

const HOSTS = ["fcm.googleapis.com", "web.push.apple.com"]
const SUFFIXES = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"]

/** The address comes from the browser, and our server calls it. Only the browser makers' own push services are ever called. */
export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    return u.protocol === "https:" && !u.port && !u.username && !u.password && (HOSTS.includes(u.hostname) || SUFFIXES.some((s) => u.hostname.endsWith(s)))
  } catch {
    return false
  }
}

const P256 = { name: "ECDH", namedCurve: "P-256" } as const
const hkdf = async (salt: Bytes, secret: Bytes, info: Bytes, length: number) =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]), length * 8))

/** One aes128gcm record. `fixed` is for the test against the RFC's own example; real messages use a fresh key and salt. */
export async function encryptForBrowser(to: Pick<PushSubscriptionKeys, "p256dh" | "auth">, text: string, fixed?: { keys: CryptoKeyPair; salt: Bytes }): Promise<Bytes> {
  const theirs = bytes(to.p256dh)
  const keys = fixed?.keys ?? (await crypto.subtle.generateKey(P256, true, ["deriveBits"]))
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey))
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, P256, false, []) }, keys.privateKey, 256))
  const secret = await hkdf(bytes(to.auth), shared, join(utf8("WebPush: info\0"), theirs, ours), 32)
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, secret, utf8("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"])
  const nonce = await hkdf(salt, secret, utf8("Content-Encoding: nonce\0"), 12)
  // 2 marks the last (here the only) record.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, join(utf8(text), new Uint8Array([2]))))
  return join(salt, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([ours.length]), ours, sealed)
}

/** Our signature for one push service. `contact` is where that service can reach us about a problem. */
export async function vapidHeader(endpoint: string, keys: VapidKeys, contact: string, now = Date.now()): Promise<string> {
  const point = bytes(keys.publicKey)
  const key = await importJWK({ kty: "EC", crv: "P-256", x: b64(point.subarray(1, 33)), y: b64(point.subarray(33)), d: keys.privateKey }, "ES256")
  const token = await new SignJWT({}).setProtectedHeader({ typ: "JWT", alg: "ES256" }).setAudience(new URL(endpoint).origin).setSubject(contact).setExpirationTime(Math.floor(now / 1000) + 12 * 3600).sign(key)
  return `vapid t=${token}, k=${keys.publicKey}`
}

const contact = () => process.env.VAPID_SUBJECT?.trim() || `https://${(process.env.ROOT_DOMAIN ?? "").trim()}`

/** Sends one message. Never throws. `topic` lets a newer message replace one still waiting for a phone that is off. */
export async function sendPush(to: PushSubscriptionKeys, payload: object, opts: { ttlSeconds: number; topic?: string }, fetcher: typeof fetch = fetch): Promise<PushResult> {
  const keys = vapidKeys()
  if (!keys || !isPushService(to.endpoint)) return "refused"
  let request: RequestInit
  try {
    request = {
      method: "POST",
      redirect: "manual",
      headers: {
        Authorization: await vapidHeader(to.endpoint, keys, contact()),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(opts.ttlSeconds),
        Urgency: "high",
        ...(opts.topic ? { Topic: opts.topic } : {}),
      },
      body: await encryptForBrowser(to, JSON.stringify(payload)),
    }
  } catch {
    return "gone" // keys that are not a browser's keys can never work
  }
  try {
    const res = await fetcher(to.endpoint, { ...request, signal: AbortSignal.timeout(6_000) })
    if (res.ok) return "sent"
    if (res.status === 404 || res.status === 410) return "gone"
    return res.status === 429 || res.status >= 500 ? "busy" : "refused"
  } catch {
    return "busy"
  }
}

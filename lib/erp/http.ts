import { ErpError } from "./types"

/**
 * Owners paste links that Tany's server then fetches, so a link must never reach Tany's own network: only public https
 * hosts are allowed. Hostnames that resolve to private addresses cannot be caught here without DNS (not available in
 * Workers); the platform's egress has no private network to reach, and redirects are followed by hand so each hop is
 * checked again.
 */
export function checkPublicUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new ErpError("Enter a full link starting with https://", "data")
  }
  if (url.protocol !== "https:") throw new ErpError("The link must start with https://", "data")
  if (url.username || url.password) throw new ErpError("Remove the user name and password from the link.", "data")
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (blockedHost(host)) throw new ErpError("That link points to a private address. Use the public link of your ERP.", "data")
  return url
}

const BLOCKED_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".intranet", ".ts.net"]

function blockedHost(host: string): boolean {
  if (!host || host === "localhost" || !host.includes(".") && !host.includes(":")) return true
  if (BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return true
  if (host.includes(":")) return blockedIpv6(host)
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) return blockedIpv4(v4.slice(1).map(Number))
  // Numeric forms browsers still accept, like 2130706433 or 0x7f.1.
  return /^[0-9.]+$/.test(host) || /^0x/i.test(host)
}

function blockedIpv4([a, b]: number[]): boolean {
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
}

function blockedIpv6(host: string): boolean {
  const h = host.toLowerCase()
  if (h === "::" || h === "::1") return true
  if (h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true
  // IPv4-mapped and -translated addresses, in dotted form or as URL parsing rewrites them (::ffff:7f00:1).
  const dotted = h.match(/::ffff:(?:0:)?(\d+\.\d+\.\d+\.\d+)$/)
  if (dotted) return blockedIpv4(dotted[1].split(".").map(Number))
  const hex = h.match(/::ffff:(?:0:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (hex) {
    const hi = parseInt(hex[1], 16)
    const lo = parseInt(hex[2], 16)
    return blockedIpv4([hi >> 8, hi & 255, lo >> 8, lo & 255])
  }
  // NAT64 and other embeddings of IPv4 are refused outright rather than decoded.
  return h.startsWith("64:ff9b:") || h.startsWith("::") 
}

export type FetchOptions = { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; maxBytes?: number }

const MAX_REDIRECTS = 4

/**
 * Fetch a page of an ERP or a pasted link: public https only, a time limit, a size limit, redirects re-checked. Errors come
 * back as ErpError with owner-friendly words; response bodies are never put in an error, since they may hold data.
 */
export async function erpFetch(raw: string, opts: FetchOptions = {}): Promise<{ status: number; text: string; contentType: string }> {
  let url = checkPublicUrl(raw)
  const timeoutMs = opts.timeoutMs ?? 15_000
  const maxBytes = opts.maxBytes ?? 8 * 1024 * 1024
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response
    try {
      res = await fetch(url, { method: opts.method ?? "GET", headers: opts.headers, body: opts.body, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) })
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
      throw new ErpError(timedOut ? `${url.hostname} took too long to answer.` : `Could not reach ${url.hostname}.`, "temporary")
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      // A redirect never carries the method or body on, so credentials in a POST body cannot be replayed elsewhere.
      if (opts.method && opts.method !== "GET") throw new ErpError(`${url.hostname} sent the request somewhere else. Check the link.`, "data")
      url = checkPublicUrl(new URL(res.headers.get("location")!, url).toString())
      continue
    }
    const declared = Number(res.headers.get("content-length") ?? 0)
    if (declared > maxBytes) throw new ErpError("The file is too large. Keep it under 8 MB.", "data")
    const text = await res.text()
    if (text.length > maxBytes) throw new ErpError("The file is too large. Keep it under 8 MB.", "data")
    return { status: res.status, text, contentType: res.headers.get("content-type") ?? "" }
  }
  throw new ErpError("The link redirects too many times.", "data")
}

/** JSON call to an ERP API. 401/403 become an "auth" error so the connection asks the owner for new keys. */
export async function erpJson<T>(url: string, opts: FetchOptions & { label: string }): Promise<T> {
  const res = await erpFetch(url, { ...opts, headers: { Accept: "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...opts.headers } })
  if (res.status === 401 || res.status === 403) throw new ErpError(`${opts.label} did not accept the keys. Check them, or connect again.`, "auth")
  if (res.status === 429) throw new ErpError(`${opts.label} asked Tanyverse to slow down. It will try again shortly.`, "temporary")
  let body: unknown
  try {
    body = res.text ? JSON.parse(res.text) : {}
  } catch {
    throw new ErpError(`${opts.label} answered with something that is not data. Check the link.`, res.status >= 500 ? "temporary" : "data")
  }
  if (res.status >= 400) throw new ErpError(`${opts.label}: ${apiMessage(body) ?? `error ${res.status}`}`, res.status >= 500 ? "temporary" : "data")
  return body as T
}

/** The ERP's own short error text, when it gives one. Trimmed, since it is shown to the owner and stored. */
export function apiMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const b = body as Record<string, unknown>
  const candidate = b.message ?? b.exception ?? b._server_messages ?? (b.error as Record<string, unknown> | undefined)?.message ?? b.error
  if (typeof candidate !== "string") return null
  return candidate.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 200) || null
}

/** Whole rupees from what ERPs send: numbers, "1,299.50", "₹ 99". Null when there is no number. */
export function toRupees(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(String(value).replace(/[₹,\s]|rs\.?|inr/gi, ""))
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

/** Whole units of stock. Negative ERP stock (billed before purchase entry) counts as none. */
export function toUnits(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(String(value).replace(/[,\s]/g, ""))
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null
}

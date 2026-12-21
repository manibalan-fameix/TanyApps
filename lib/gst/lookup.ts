/**
 * Looks a GST number up in the GST register through gstinapi.in (https://www.gstinapi.in/docs).
 * Only a successful lookup is charged; a wrong number, an unregistered one or an outage costs nothing.
 * Server only: the key never reaches a browser.
 */
import { type GstApiData, type GstDetails, cleanGstin, isValidGstin, toGstDetails } from "./gstin"

const BASE = "https://www.gstinapi.in/v1/gstin/"

export const gstLookupKey = () => process.env.GSTINAPI_KEY?.trim() || null
/** Onboarding offers "Fill from GST" only when a key is set. */
export const gstLookupEnabled = () => Boolean(gstLookupKey())

export type GstLookup = { ok: true; details: GstDetails } | { ok: false; error: string }

const MESSAGES: Record<number, string> = {
  400: "That GST number is not right. Check it and try again.",
  404: "No business is registered with that GST number.",
  429: "Too many lookups just now. Try again in a minute.",
}
const UNAVAILABLE = "GST lookup is not working right now. Fill in your details below."

export async function lookupGstin(raw: string, fetcher: typeof fetch = fetch): Promise<GstLookup> {
  const gstin = cleanGstin(raw)
  if (!isValidGstin(gstin)) return { ok: false, error: MESSAGES[400] }
  const key = gstLookupKey()
  if (!key) return { ok: false, error: UNAVAILABLE }
  let res: Response
  try {
    // ?include=profile fills the district and city at no extra cost.
    res = await fetcher(`${BASE}${encodeURIComponent(gstin)}?include=profile`, {
      headers: { "x-api-key": key, accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    })
  } catch {
    return { ok: false, error: UNAVAILABLE }
  }
  if (!res.ok) {
    // 401, 402 (out of credits), 403 and 5xx are ours to fix, not the owner's: tell us, and let them type it in.
    if (!MESSAGES[res.status]) console.error(`gst lookup failed: HTTP ${res.status}`)
    return { ok: false, error: MESSAGES[res.status] ?? UNAVAILABLE }
  }
  const body = (await res.json().catch(() => null)) as { success?: boolean; data?: GstApiData } | null
  if (!body?.success || !body.data) return { ok: false, error: UNAVAILABLE }
  return { ok: true, details: toGstDetails(gstin, body.data) }
}

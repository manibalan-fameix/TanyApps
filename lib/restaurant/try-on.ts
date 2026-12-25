// Virtual try-on for clothing shops: a customer's photo and the piece's photo go to Tany's try-on service (FASHN VTON v1.5 on a
// GPU, deploy/tryon), and one picture of the customer wearing the piece comes back. Server only.
//
// Privacy: the customer's photo passes straight through to the service and back. Tany never stores it or the result, and never
// logs anything about either.

import { msg } from "../i18n/translate.ts"

/** Largest customer photo accepted. The browser shrinks every photo to a JPEG well under this first. */
export const MAX_TRY_ON_PHOTO_BYTES = 4 * 1024 * 1024
/** Largest product photo sent on. */
const MAX_GARMENT_BYTES = 8 * 1024 * 1024
/** One picture takes seconds on a server GPU; waiting in line can add a little more. */
const SERVICE_TIMEOUT_MS = 120_000

type Env = Record<string, string | undefined>

/** Whether the try-on service is set up (TRYON_URL and TRYON_SECRET). Without it the Try it on button is not shown. */
export function tryOnConfigured(env: Env = process.env): boolean {
  return Boolean(env.TRYON_URL?.trim() && env.TRYON_SECRET?.trim())
}

export type TryOnResult = { ok: true; image: ArrayBuffer } | { ok: false; status: number; error: string }

/** Fetches the product photo, capped in size, so the service gets bytes and never a link it would have to follow. */
export async function fetchGarmentPhoto(url: string, base: string, fetcher: typeof fetch = fetch): Promise<Blob | null> {
  let target: URL
  try {
    target = new URL(url, base)
  } catch {
    return null
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") return null
  try {
    const res = await fetcher(target, { signal: AbortSignal.timeout(15_000) })
    if (!res.ok) return null
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim()
    if (!type.startsWith("image/")) return null
    if (Number(res.headers.get("content-length") ?? 0) > MAX_GARMENT_BYTES) return null
    const bytes = await res.arrayBuffer()
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_GARMENT_BYTES) return null
    return new Blob([bytes], { type })
  } catch {
    return null
  }
}

/** Sends both photos to the try-on service and returns the JPEG it makes. */
export async function runTryOn(
  input: { person: Blob; garment: Blob; category: "tops" | "bottoms" | "one-pieces" },
  env: Env = process.env,
  fetcher: typeof fetch = fetch,
): Promise<TryOnResult> {
  const base = env.TRYON_URL?.trim().replace(/\/+$/, "")
  const secret = env.TRYON_SECRET?.trim()
  if (!base || !secret) return { ok: false, status: 503, error: msg("Try-on is not available right now.") }

  const form = new FormData()
  form.set("person", input.person, "person.jpg")
  form.set("garment", input.garment, "garment")
  form.set("category", input.category)
  // Shop photos usually show the piece on a model; the service handles flat photos either way.
  form.set("garment_photo_type", "model")

  let res: Response
  try {
    res = await fetcher(`${base}/tryon`, { method: "POST", body: form, headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS) })
  } catch {
    console.error("try-on service unreachable")
    return { ok: false, status: 503, error: msg("Try-on is busy right now. Please try again in a minute.") }
  }
  if (res.status === 503) return { ok: false, status: 503, error: msg("Try-on is busy right now. Please try again in a minute.") }
  if (res.status === 415 || res.status === 413 || res.status === 400) return { ok: false, status: 422, error: msg("We could not use that photo. Try a clear, front-facing photo of yourself.") }
  if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
    console.error(`try-on service failed (status ${res.status})`)
    return { ok: false, status: 502, error: msg("Something went wrong. Please try again.") }
  }
  return { ok: true, image: await res.arrayBuffer() }
}

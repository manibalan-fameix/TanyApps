import { NextResponse } from "next/server"

import { tenantFrom } from "@/lib/core/guards"
import { sameOrigin } from "@/lib/core/login/origin"
import { rateLimit } from "@/lib/core/rate-limit"
import { checkPhotoBytes } from "@/lib/media/photo-check"
import { readBodyUpTo } from "@/lib/media/read-body"
import { readFashion } from "@/lib/restaurant/fashion"
import { dishPhotos } from "@/lib/restaurant/storefront"
import { loadStorefront } from "@/lib/restaurant/storefront-data"
import { MAX_TRY_ON_PHOTO_BYTES, fetchGarmentPhoto, runTryOn, tryOnConfigured } from "@/lib/restaurant/try-on"
import { msg } from "@/lib/i18n/translate"
import { storeTerms } from "@/lib/verticals/terms"

const headers = { "Cache-Control": "no-store" }
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Try a clothing shop's piece on: the body is the customer's photo (a JPEG the browser has already shrunk), `?item=` is the piece.
 * Only pieces the owner switched try-on on for. The photo goes straight to the try-on service and the picture straight back;
 * neither is stored. Each picture costs GPU time, so it is limited per visitor and per shop.
 */
export async function POST(req: Request) {
  if (!tryOnConfigured()) return fail(404, "Not found")
  const ctx = await tenantFrom(req.headers, "retail")
  if (!ctx || !storeTerms(ctx.dealer.industry, ctx.dealer.businessType).fashion) return fail(404, "Not found")
  if (!sameOrigin(req)) return fail(403, "Not allowed")

  const itemId = new URL(req.url).searchParams.get("item") ?? ""
  if (!UUID.test(itemId)) return fail(400, "Bad request.")
  if ((req.headers.get("content-type") ?? "").split(";")[0].trim() !== "image/jpeg") return fail(415, "Photos must be JPEG.")
  if (Number(req.headers.get("content-length") ?? 0) > MAX_TRY_ON_PHOTO_BYTES) return fail(413, msg("That photo is too large."))

  if (!(await rateLimit(`try-on:ip:${ctx.ip}`, 6, 10 * 60_000))) return fail(429, msg("You have tried a lot of pieces. Please wait a few minutes."))
  if (!(await rateLimit(`try-on:shop:${ctx.dealer.id}`, 300, 24 * 60 * 60_000))) return fail(429, msg("Try-on is busy today. Please try again tomorrow."))

  const store = await loadStorefront(ctx.dealer)
  const dish = store.dishes.find((d) => d.id === itemId)
  const category = dish ? readFashion(dish.details.fashion).tryOn : ""
  if (!dish || !category) return fail(404, msg("This piece cannot be tried on."))
  const photoUrl = dishPhotos(dish)[0]
  if (!photoUrl) return fail(404, msg("This piece cannot be tried on."))

  const body = await readBodyUpTo(req, MAX_TRY_ON_PHOTO_BYTES)
  if (!body || body.length === 0) return fail(413, msg("That photo is too large."))
  if (checkPhotoBytes(body, "image/jpeg")) return fail(415, msg("That file is not a photo we can use."))

  const garment = await fetchGarmentPhoto(photoUrl, req.url)
  if (!garment) return fail(502, msg("Something went wrong. Please try again."))

  const result = await runTryOn({ person: new Blob([body as BlobPart], { type: "image/jpeg" }), garment, category })
  if (!result.ok) return fail(result.status, result.error)
  return new NextResponse(result.image, { headers: { ...headers, "Content-Type": "image/jpeg" } })
}

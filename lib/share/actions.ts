"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { audit } from "../core/audit"
import { industrySession } from "../core/guards"
import { rateLimit } from "../core/rate-limit"
import { isUniqueViolation } from "../cabs/pg"
import { campaigns, coupons } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { imageKey, isOwnImage } from "../restaurant/images"
import { generateShortCode } from "../short-code"
import { getStorage } from "../storage"
import { siteUrl } from "../tenant/domains"
import { INDUSTRY_KEYS } from "../verticals"
import { campaignPath, campaignSchema } from "./campaign"
import { bannerForShare, loadShareCatalog } from "./catalog"

type Fail = { ok: false; error: string }
const denied: Fail = { ok: false, error: "Please sign in again." }
const uuid = z.string().uuid()

/** The signed-in business, of any kind. Its id comes from the session, never from the request. */
const session = () => industrySession(INDUSTRY_KEYS)

/** Makes a campaign, or saves changes to one. Its link never changes, so posts already shared keep working. */
export async function saveCampaign(id: string | null, input: unknown): Promise<{ ok: true; id: string; code: string; url: string } | Fail> {
  const s = await session()
  if (!s) return denied
  const parsed = campaignSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: "Campaign not found." }
  if (!(await rateLimit(`campaign-write:${s.dealer.id}`, 60, 60_000))) return { ok: false, error: "Too many changes. Try again in a minute." }
  const content = parsed.data
  const db = scopedDb(s.dealer.id)
  if (!isOwnImage(getStorage(), s.dealer.id, content.photoUrl)) return { ok: false, error: "Upload the photo again." }
  if (content.couponCode && (await db.coupons.count(eq(coupons.code, content.couponCode))) === 0) return { ok: false, error: "That coupon no longer exists." }

  let saved: { id: string; code: string } | null = null
  if (id) {
    const [row] = await db.campaigns.update({ name: content.name, content, updatedAt: new Date() }, eq(campaigns.id, id)).returning({ id: campaigns.id, code: campaigns.code })
    if (!row) return { ok: false, error: "Campaign not found." }
    saved = row
  } else {
    for (let attempt = 0; !saved && attempt < 5; attempt++) {
      try {
        const [row] = await db.campaigns.insert({ code: generateShortCode(6), name: content.name, content }).returning({ id: campaigns.id, code: campaigns.code })
        saved = row
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
      }
    }
    if (!saved) return { ok: false, error: "Could not make a link. Please try again." }
  }
  revalidatePath("/campaigns")
  return { ok: true, id: saved.id, code: saved.code, url: await siteUrl(s.dealer.slug, campaignPath(saved.code)) }
}

/** Removes a campaign and its visit counts. Its link then shows the business's front page; orders already placed are kept. */
export async function deleteCampaign(id: string): Promise<{ ok: true } | Fail> {
  const s = await session()
  if (!s) return denied
  if (!s.owner) return { ok: false, error: "Only the owner can delete a campaign." }
  if (!uuid.safeParse(id).success) return { ok: false, error: "Campaign not found." }
  const db = scopedDb(s.dealer.id)
  await db.campaigns.delete(eq(campaigns.id, id))
  await audit(db, { actorType: "user", actorId: s.userId, action: "campaign.delete", entity: "campaign", entityId: id })
  revalidatePath("/campaigns")
  return { ok: true }
}

/** Where to upload the owner's own poster picture. */
export async function requestPosterPhotoUpload(): Promise<{ ok: true; url: string; method: string; headers: Record<string, string>; publicUrl: string } | Fail> {
  const s = await session()
  if (!s) return denied
  if (!(await rateLimit(`poster-image:${s.dealer.id}`, 40, 60 * 60_000))) return { ok: false, error: "Too many uploads. Try again later." }
  const storage = getStorage()
  const key = imageKey(s.dealer.id, "banner", crypto.randomUUID())
  const target = await storage.presignPut(key, "image/jpeg")
  return { ok: true, url: target.url, method: target.method, headers: target.headers, publicUrl: storage.publicUrl(key) }
}

const targetSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("home") }),
  z.object({ type: z.literal("item"), id: uuid }),
  z.object({ type: z.literal("coupon"), code: z.string().trim().max(30) }),
  z.object({ type: z.literal("banner"), id: uuid }),
])
export type ShareTarget = z.infer<typeof targetSchema>

export type Shareable = { title: string; url: string; caption: string; imageUrl: string | null }

/** Everything needed to share one thing straight away: its public link, a starting caption and its photo. */
export async function getShareable(input: unknown): Promise<{ ok: true; share: Shareable } | Fail> {
  const s = await session()
  if (!s) return denied
  const parsed = targetSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Nothing to share." }
  const target = parsed.data
  const name = s.dealer.displayName
  const catalog = await loadShareCatalog(s.dealer)
  const make = async (title: string, path: string, lines: string[], imageUrl: string | null = null) => ({
    ok: true as const,
    share: { title, url: await siteUrl(s.dealer.slug, path), caption: [...lines, "", `👉 ${catalog.action.en}:`].join("\n"), imageUrl },
  })

  if (target.type === "home") return make(catalog.home.label, catalog.home.path, [`✨ ${name}`])
  if (target.type === "item") {
    const item = catalog.items.find((i) => i.id === target.id)
    if (!item) return { ok: false, error: "This is not showing on your page right now, so there is nothing to share." }
    return make(item.name, item.path, [`✨ ${item.name}`, ...(item.price ? [item.was ? `${item.price} (was ${item.was})` : item.price] : []), `📍 ${name}`], item.imageUrl)
  }
  if (target.type === "coupon") {
    const offer = catalog.offers.find((o) => o.code === target.code)
    if (!offer) return { ok: false, error: "This coupon is paused or has expired, so there is nothing to share." }
    return make(offer.code, "/offers", [`🎁 ${offer.text}`, `Use code ${offer.code}`, `📍 ${name}`])
  }
  const banner = await bannerForShare(s.dealer.id, target.id)
  if (!banner?.isActive) return { ok: false, error: "This banner is hidden, so there is nothing to share." }
  return make(banner.title, "/offers", [`🎁 ${banner.title}`, ...(banner.subtitle ? [banner.subtitle] : []), `📍 ${name}`], banner.imageUrl)
}

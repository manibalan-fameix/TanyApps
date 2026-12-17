import { and, asc, desc, eq, inArray } from "drizzle-orm"

import { HERO_ANGLE } from "../angles"
import { titleOf } from "../cars/title"
import { banners, carMedia, cars, coupons, menuItems, packages } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { formatRupees } from "../restaurant/menu"
import { getStorage } from "../storage"
import type { DealerProfile } from "../tenant/dealer"

/** The little of a business that deciding what it can share needs. */
type Sharer = Pick<DealerProfile, "id" | "industry" | "businessType">
import { isOrderIndustry } from "../verticals"
import { storeTerms } from "../verticals/terms"
import { getAllVariants } from "../variants/repo"
import type { LanguageKey } from "./campaign"

/** One thing a business can put on a post: a dish, a product, a car or a tour. */
export type ShareItem = {
  id: string
  name: string
  price: string | null
  /** The earlier price, when it is on offer. */
  was: string | null
  imageUrl: string | null
  /** The page for it on the business's own site. */
  path: string
}

export type ShareOffer = { code: string; text: string }

export type ShareCatalog = {
  items: ShareItem[]
  offers: ShareOffer[]
  /** The business's front door: where its customers order or book. */
  home: { path: string; label: string }
  action: Record<LanguageKey, string>
  nouns: { item: string; items: string }
}

const MAX_CHOICES = 500

export function offerText(c: { kind: string; value: number; maxDiscount: number | null; minOrder: number }): string {
  const off = c.kind === "percent" ? `${c.value}% off${c.maxDiscount ? ` up to ${formatRupees(c.maxDiscount)}` : ""}` : `${formatRupees(c.value)} off`
  return c.minOrder ? `${off} on orders above ${formatRupees(c.minOrder)}` : off
}

async function orderItems(dealer: Sharer): Promise<ShareItem[]> {
  const rows = await scopedDb(dealer.id).menuItems.select(and(eq(menuItems.published, true), eq(menuItems.isAvailable, true)), {
    orderBy: [desc(menuItems.isFeatured), asc(menuItems.name)],
    limit: MAX_CHOICES,
  })
  return rows.map((i) => {
    const price = i.portions.length ? Math.min(...i.portions.map((p) => p.price)) : i.price
    const onOffer = !i.portions.length && i.compareAtPrice !== null && i.compareAtPrice > i.price
    return {
      id: i.id,
      name: i.name,
      price: `${i.portions.length > 1 ? "from " : ""}${formatRupees(price)}`,
      was: onOffer ? formatRupees(i.compareAtPrice!) : null,
      imageUrl: i.imageUrl,
      path: `/dish/${i.id}`,
    }
  })
}

async function carItems(dealer: Sharer): Promise<ShareItem[]> {
  const db = scopedDb(dealer.id)
  const [live, variants] = await Promise.all([db.cars.select(eq(cars.status, "live"), { orderBy: [desc(cars.listedAt)], limit: MAX_CHOICES }), getAllVariants()])
  if (live.length === 0) return []
  const heroes = await db.carMedia.select(and(inArray(carMedia.carId, live.map((c) => c.id)), eq(carMedia.angle, HERO_ANGLE)))
  const hero = new Map(heroes.map((m) => [m.carId, m.r2Key]))
  const variant = new Map(variants.map((v) => [v.id, v]))
  const storage = getStorage()
  return live.map((c) => {
    const key = hero.get(c.id)
    return {
      id: c.id,
      name: titleOf(c.year, c.variantId ? (variant.get(c.variantId) ?? null) : null),
      price: c.askingPrice ? formatRupees(c.askingPrice) : null,
      was: null,
      imageUrl: key ? storage.publicUrl(key) : null,
      path: `/${c.slug}`,
    }
  })
}

async function tourItems(dealer: Sharer): Promise<ShareItem[]> {
  const rows = await scopedDb(dealer.id).packages.select(eq(packages.active, true), { orderBy: [asc(packages.name)], limit: MAX_CHOICES })
  return rows.map((p) => {
    const prices = Object.values(p.vehicleClassPrices).filter((n) => n > 0)
    return {
      id: p.id,
      name: `${p.name} (${p.days} ${p.days === 1 ? "day" : "days"})`,
      // Tour prices are stored in paise.
      price: prices.length ? `from ${formatRupees(Math.round(Math.min(...prices) / 100))}` : null,
      was: null,
      imageUrl: p.imageUrls[0] ?? null,
      // Tours are booked from the booking page; they have no page of their own.
      path: "/",
    }
  })
}

/** What this business can share, read through its own scope only. */
export async function loadShareCatalog(dealer: Sharer, now = new Date()): Promise<ShareCatalog> {
  if (isOrderIndustry(dealer.industry)) {
    const t = storeTerms(dealer.industry, dealer.businessType)
    const [items, couponRows] = await Promise.all([
      orderItems(dealer),
      scopedDb(dealer.id).coupons.select(eq(coupons.isActive, true), { orderBy: [desc(coupons.createdAt)] }),
    ])
    return {
      items,
      offers: couponRows.filter((c) => !c.expiresAt || c.expiresAt > now).map((c) => ({ code: c.code, text: offerText(c) })),
      home: { path: "/", label: "Ordering link" },
      action: { en: "Order online", ta: "ஆன்லைனில் ஆர்டர் செய்யுங்கள்" },
      nouns: { item: t.item, items: t.items },
    }
  }
  if (dealer.industry === "cabs") {
    return {
      items: await tourItems(dealer),
      offers: [],
      home: { path: "/", label: "Booking link" },
      action: { en: "Book your ride online", ta: "ஆன்லைனில் முன்பதிவு செய்யுங்கள்" },
      nouns: { item: "tour package", items: "tour packages" },
    }
  }
  return {
    items: await carItems(dealer),
    offers: [],
    home: { path: "/", label: "Showroom link" },
    action: { en: "See photos and details", ta: "படங்கள் மற்றும் விவரங்களைப் பாருங்கள்" },
    nouns: { item: "car", items: "cars" },
  }
}

/** A banner's words, for sharing it with the offers page. */
export async function bannerForShare(dealerId: string, id: string) {
  const [row] = await scopedDb(dealerId).banners.select(eq(banners.id, id), { limit: 1 })
  return row ?? null
}

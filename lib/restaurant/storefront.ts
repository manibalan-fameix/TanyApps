import type { RentalTerms } from "./rental"
import type { Advance } from "../experts/advance"
import type { ServiceGuide } from "../db/schema/menu.ts"
import { msg } from "../i18n/translate.ts"

import type { FashionDraft } from "./fashion"

export type StoreDish = {
  id: string
  name: string
  description: string
  price: number
  compareAt: number | null
  portions: { label: string; price: number }[]
  imageUrl: string | null
  isVeg: boolean
  isAvailable: boolean
  isFeatured: boolean
  categoryId: string | null
  categoryName: string
  /** From approved reviews of orders with this item. Loaded for services only; null when nobody has reviewed it yet. */
  rating?: { value: number; count: number } | null
  details: { sku?: string; brand?: string; barcode?: string; hsn?: string; gst?: number; packSize?: string; shelfLife?: string; origin?: string; unit?: string; durationMinutes?: number; photos?: string[]; guide?: ServiceGuide; fashion?: FashionDraft; rental?: RentalTerms | null; advance?: Advance | null }
  /** Units left when only a few are (clothing shops show "Only 3 left"). Null when stock is not counted or there are plenty. */
  fewLeft?: number | null
}

export type StoreCategory = { id: string; name: string; slug: string; count: number }

/** URL-safe name for a category page. Two categories that collapse to the same slug get a numeric suffix. */
export function categorySlugs(names: { id: string; name: string; publicSlug?: string | null }[]): Map<string, string> {
  const used = new Map<string, number>()
  const out = new Map<string, string>()
  for (const c of names) {
    const base = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "category"
    const n = used.get(base) ?? 0
    used.set(base, n + 1)
    out.set(c.id, c.publicSlug ?? (n === 0 ? base : `${base}-${n + 1}`))
  }
  return out
}

/** Every photo of a dish or service, the cover first. */
export function dishPhotos(d: Pick<StoreDish, "imageUrl" | "details">): string[] {
  return [...new Set([d.imageUrl, ...(d.details.photos ?? [])].filter((u): u is string => Boolean(u)))]
}

/** Whole-percent saving when a dish is on offer, else null. */
export function offerPercent(d: Pick<StoreDish, "price" | "compareAt">): number | null {
  if (d.compareAt === null || d.compareAt <= d.price) return null
  return Math.round(((d.compareAt - d.price) / d.compareAt) * 100)
}

/**
 * The original price to show struck out beside the price, or null. It is kept once per item, so an item with sizes shows it
 * only when its lowest size costs the item's price (sizes at different prices would make it wrong for some of them).
 */
export function struckPrice(d: Pick<StoreDish, "price" | "compareAt" | "portions">): number | null {
  if (offerPercent(d) === null) return null
  const from = d.portions.length ? Math.min(...d.portions.map((p) => p.price)) : d.price
  return from === d.price ? d.compareAt : null
}

export const isOnOffer = (d: Pick<StoreDish, "price" | "compareAt">) => offerPercent(d) !== null

export type DishFilterKey = "inStock" | "veg" | "nonVeg" | "bestseller" | "offer" | "portions"

export const DISH_FILTERS: { key: DishFilterKey; label: string }[] = [
  { key: "inStock", label: msg("Available") },
  { key: "veg", label: msg("Veg") },
  { key: "nonVeg", label: msg("Non-veg") },
  { key: "bestseller", label: msg("Bestseller") },
  { key: "offer", label: msg("On offer") },
  { key: "portions", label: msg("Portions") },
]

/** Search by name, description and category, then every active filter must pass. */
export function filterDishes(dishes: StoreDish[], query: string, active: ReadonlySet<DishFilterKey>): StoreDish[] {
  const q = query.trim().toLowerCase()
  return dishes.filter((d) => {
    if (q && !`${d.name} ${d.description} ${d.categoryName}`.toLowerCase().includes(q)) return false
    if (active.has("inStock") && !d.isAvailable) return false
    if (active.has("veg") && !d.isVeg) return false
    if (active.has("nonVeg") && d.isVeg) return false
    if (active.has("bestseller") && !d.isFeatured) return false
    if (active.has("offer") && !isOnOffer(d)) return false
    if (active.has("portions") && d.portions.length === 0) return false
    return true
  })
}

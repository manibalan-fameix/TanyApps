import { z } from "zod"

import { fashionSchema } from "./fashion"

import { MAX_SERVICE_MINUTES } from "../experts/settings"
import { catalogueLimit, type PlanKey } from "../plans"

export const MAX_PORTIONS = 6
/** Photos one service may have, the cover included. */
export const MAX_PHOTOS = 6

export const portionSchema = z.object({
  label: z.string().trim().min(1, "Name the portion, like Half or Full.").max(30),
  price: z.number().int("Use whole rupees.").min(0).max(1_000_000),
})

/** How much a service's details page can hold (TanyExpert). */
export const GUIDE_LIMITS = { covered: 10, notCovered: 10, needs: 6, equipment: 9, results: 6 } as const

const guideLine = z.string().trim().min(1).max(80, "Keep each line under 80 letters.")
const guidePhoto = z.string().trim().max(500)

/** The sections of a service's details page. Each photo is checked on the server like `imageUrl`. */
export const serviceGuideSchema = z.object({
  covered: z.array(guideLine).max(GUIDE_LIMITS.covered, `List at most ${GUIDE_LIMITS.covered} things that are covered.`).default([]),
  notCovered: z.array(guideLine).max(GUIDE_LIMITS.notCovered, `List at most ${GUIDE_LIMITS.notCovered} things that are not covered.`).default([]),
  needs: z.array(guideLine).max(GUIDE_LIMITS.needs, `List at most ${GUIDE_LIMITS.needs} things you need from the customer.`).default([]),
  equipment: z
    .array(z.object({ name: z.string().trim().min(1, "Name each piece of equipment.").max(40, "Keep equipment names under 40 letters."), photo: guidePhoto.default("") }))
    .max(GUIDE_LIMITS.equipment, `Add at most ${GUIDE_LIMITS.equipment} pieces of equipment.`)
    .default([]),
  results: z
    .array(z.object({ before: guidePhoto.min(1, "Add both the before and the after photo."), after: guidePhoto.min(1, "Add both the before and the after photo.") }))
    .max(GUIDE_LIMITS.results, `Add at most ${GUIDE_LIMITS.results} before and after pairs.`)
    .default([]),
})

/** How long a service takes (TanyExpert). */
export const durationSchema = z.number().int("Enter the time in whole minutes.").min(5, "A service takes at least 5 minutes.").max(MAX_SERVICE_MINUTES, `A service can take at most ${MAX_SERVICE_MINUTES / 60} hours.`)

export const menuItemSchema = z.object({
  name: z.string().trim().min(2, "Enter the dish name.").max(80),
  description: z.string().trim().max(400).default(""),
  categoryId: z.string().uuid().nullable().default(null),
  price: z.number().int("Use whole rupees.").min(0, "Price cannot be negative.").max(1_000_000),
  compareAtPrice: z.number().int().min(1).max(1_000_000).nullable().default(null),
  portions: z.array(portionSchema).max(MAX_PORTIONS).default([]),
  /** A file uploaded by this restaurant (checked on the server), or empty. */
  imageUrl: z.string().trim().max(500).default(""),
  isVeg: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  /** Left out: unchanged. */
  durationMinutes: durationSchema.optional(),
  /** More photos after the cover (TanyExpert). Left out: unchanged. Each is checked on the server like `imageUrl`. */
  photos: z.array(z.string().trim().min(1).max(500)).max(MAX_PHOTOS - 1, `Add at most ${MAX_PHOTOS} photos.`).optional(),
  /** What the details page says (TanyExpert). Left out: unchanged. */
  guide: serviceGuideSchema.optional(),
  /** Clothing shops: colour, style code, size chart, fit, material and specifications. Left out: unchanged. */
  fashion: fashionSchema.optional(),
})
export type MenuItemInput = z.infer<typeof menuItemSchema>
export type MenuItemDraft = z.input<typeof menuItemSchema>

export const categoryNameSchema = z.string().trim().min(2, "Enter a category name.").max(40)

/** Menu items a restaurant on this plan may have. Null means unlimited. */
export function menuItemLimit(plan: PlanKey, industry = "restaurants"): number | null {
  return catalogueLimit(industry, plan)
}

export function menuLimitReached(count: number, plan: PlanKey, industry = "restaurants"): boolean {
  const max = menuItemLimit(plan, industry)
  return max !== null && count >= max
}

export const formatRupees = (n: number) => `₹${n.toLocaleString("en-IN")}`

/** "₹120" for one price, "from ₹120" when portions differ. */
export function priceLabel(item: { price: number; portions: { price: number }[] }): string {
  if (item.portions.length === 0) return formatRupees(item.price)
  const lowest = Math.min(...item.portions.map((p) => p.price))
  return item.portions.length > 1 ? `from ${formatRupees(lowest)}` : formatRupees(lowest)
}

import { z } from "zod"

import type { MenuItemDetails, MenuPortion } from "../db/schema/menu"

/** Products sent to one branch in one request. The screen sends more in several. */
export const SEND_BATCH = 100
/** Products that can be chosen at once. */
export const MAX_SEND = 5000

export const sendOptionsSchema = z
  .object({
    /** Price, original price and sizes. */
    prices: z.boolean(),
    /** Name, description, photo, category, type and product facts. */
    details: z.boolean(),
    /** Add the ones the branch does not have. */
    addMissing: z.boolean(),
  })
  .refine((o) => o.prices || o.details || o.addMissing, "Choose what to send.")
export type SendOptions = z.infer<typeof sendOptionsSchema>

export type SendItem = {
  id: string
  categoryId: string | null
  name: string
  description: string
  price: number
  compareAtPrice: number | null
  portions: MenuPortion[]
  imageUrl: string | null
  isVeg: boolean
  details: MenuItemDetails
}
export type SendPatch = Partial<Omit<SendItem, "id" | "categoryId">>

const nameKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")
const barcode = (i: SendItem) => i.details.barcode?.trim() || null

/** A branch's products, looked up the way products are matched between branches: the same barcode, else the same name. */
function finder(items: readonly SendItem[]) {
  const by = (key: (i: SendItem) => string | null) => {
    const m = new Map<string, SendItem[]>()
    for (const i of items) {
      const k = key(i)
      if (k) m.set(k, [...(m.get(k) ?? []), i])
    }
    return m
  }
  const codes = by(barcode)
  const names = by((i) => nameKey(i.name))
  return (item: SendItem): SendItem[] => {
    const code = barcode(item)
    const same = code ? codes.get(code) : undefined
    // Two barcodes that differ are two products, even under one name.
    return same ?? (names.get(nameKey(item.name)) ?? []).filter((i) => !code || !barcode(i))
  }
}

/** The shop's own billing-software code and waiting-for-a-price mark belong to one branch and are never sent. */
function facts(details: MenuItemDetails): MenuItemDetails {
  const copy = { ...details }
  delete copy.sku
  delete copy.awaitingPrice
  return copy
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

const prices = (i: SendItem): SendPatch => ({ price: i.price, compareAtPrice: i.compareAtPrice, portions: i.portions })

export type SendPlan = {
  /** Found in the branch and different there. `category` is the name to put it under, when that is being sent. */
  change: { id: string; patch: SendPatch; category: string | null }[]
  add: { item: Omit<SendItem, "id" | "categoryId">; category: string | null }[]
  /** Already the same there. */
  unchanged: number
  /** Not in the branch, and not being added. */
  missing: string[]
  /** More than one product in the branch (or in the one sending) fits, so nothing is guessed. */
  unclear: string[]
}

/**
 * What sending the products with these ids, from the whole catalogue of one branch, would do in another. Never touches stock, sold out, bestseller or hidden: those are each branch's own.
 * A blank photo or category does not remove the branch's.
 */
export function planSend(ids: ReadonlySet<string>, catalogue: readonly SendItem[], target: readonly SendItem[], options: SendOptions, categories: { source: ReadonlyMap<string, string>; target: ReadonlyMap<string, string> }): SendPlan {
  const plan: SendPlan = { change: [], add: [], unchanged: 0, missing: [], unclear: [] }
  const find = finder(target)
  const twins = finder(catalogue)
  for (const item of catalogue) {
    if (!ids.has(item.id)) continue
    const category = item.categoryId ? (categories.source.get(item.categoryId) ?? null) : null
    const matches = find(item)
    if (matches.length > 1 || twins(item).length > 1) {
      plan.unclear.push(item.name)
      continue
    }
    const [there] = matches
    if (!there) {
      if (options.addMissing) {
        const { name, description, imageUrl, isVeg } = item
        plan.add.push({ item: { name, description, imageUrl, isVeg, price: item.price, compareAtPrice: item.compareAtPrice, portions: item.portions, details: facts(item.details) }, category })
      } else plan.missing.push(item.name)
      continue
    }
    const wanted: SendPatch = {
      ...(options.prices ? prices(item) : {}),
      ...(options.details ? { name: item.name, description: item.description, isVeg: item.isVeg, ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}), details: { ...there.details, ...facts(item.details) } } : {}),
    }
    const patch = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => !same(v, there[k as keyof SendItem]))) as SendPatch
    const now = there.categoryId ? (categories.target.get(there.categoryId) ?? null) : null
    const move = options.details && category !== null && nameKey(category) !== nameKey(now ?? "") ? category : null
    if (Object.keys(patch).length || move) plan.change.push({ id: there.id, patch, category: move })
    else plan.unchanged++
  }
  return plan
}

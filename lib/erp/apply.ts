import type { MenuItemDetails, OrderLine } from "../db/schema"
import type { ErpItem } from "./types"

/** The parts of a Tany product an ERP sync reads and may change. */
export type ShopItem = { id: string; name: string; price: number; compareAtPrice: number | null; stockQuantity: number | null; isAvailable: boolean; details: MenuItemDetails }

export type MatchIndex = { bySku: Map<string, string[]>; byBarcode: Map<string, string[]>; byName: Map<string, string[]> }

const key = (s: string | undefined | null) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ")

function add(map: Map<string, string[]>, k: string, id: string) {
  if (!k) return
  const list = map.get(k)
  if (list) list.push(id)
  else map.set(k, [id])
}

/** Index of the shop's products not yet linked to an ERP item, for matching new ERP items. */
export function buildMatchIndex(items: ShopItem[], linked: Set<string>): MatchIndex {
  const index: MatchIndex = { bySku: new Map(), byBarcode: new Map(), byName: new Map() }
  for (const item of items) {
    if (linked.has(item.id)) continue
    add(index.bySku, key(item.details.sku), item.id)
    add(index.byBarcode, key(item.details.barcode), item.id)
    add(index.byName, key(item.name), item.id)
  }
  return index
}

/**
 * Finds the one Tany product an ERP item is. Item code first, then barcode (the ERP's code is often the barcode), then the
 * exact name. Two candidates at any step means "ask the owner", never a guess. A product matched here is taken out of the
 * index so two ERP items cannot claim it.
 */
export function matchItem(item: ErpItem, index: MatchIndex): string | null {
  const steps: [Map<string, string[]>, string][] = [
    [index.bySku, key(item.code)],
    [index.byBarcode, key(item.barcode)],
    [index.byBarcode, key(item.code)],
    [index.byName, key(item.name)],
  ]
  for (const [map, k] of steps) {
    if (!k) continue
    const hits = map.get(k)
    if (!hits?.length) continue
    if (hits.length > 1) return null
    const id = hits[0]
    for (const m of [index.bySku, index.byBarcode, index.byName]) for (const [mk, ids] of m) if (ids.includes(id)) m.set(mk, ids.filter((x) => x !== id))
    return id
  }
  return null
}

/**
 * Whether the shop has products this ERP item could be (more than one, so matchItem would not choose). Such an item is
 * left for the owner to link, never added as yet another product.
 */
export function hasCandidates(item: ErpItem, index: MatchIndex): boolean {
  return [
    index.bySku.get(key(item.code)),
    index.byBarcode.get(key(item.barcode)),
    index.byBarcode.get(key(item.code)),
    index.byName.get(key(item.name)),
  ].some((ids) => !!ids?.length)
}

/** Units of each product held by online orders the ERP does not know about yet. */
export function pendingUnits(orders: { id: string; lines: OrderLine[] }[], known: Set<string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const order of orders) {
    if (known.has(order.id)) continue
    for (const line of order.lines) out.set(line.itemId, (out.get(line.itemId) ?? 0) + line.qty)
  }
  return out
}

export type ItemPatch = Partial<Pick<ShopItem, "price" | "compareAtPrice" | "stockQuantity" | "isAvailable" | "details">>

/**
 * What changes on a Tany product for one ERP item. The ERP owns price, MRP, stock and tax facts; Tany keeps name, photos,
 * description and category. Stock sold online but not yet in the ERP is taken off the ERP's number, so a sync can never
 * put back a unit a customer already bought, and so is the owner's safety stock, kept for the counter. Null when nothing differs.
 */
export function planItemUpdate(current: ShopItem, item: ErpItem, pending: number, safetyStock = 0): ItemPatch | null {
  const patch: ItemPatch = {}
  if (item.price !== null && item.price !== undefined && item.price !== current.price) patch.price = item.price
  const price = patch.price ?? current.price
  if (item.mrp !== undefined) {
    const compareAt = item.mrp !== null && item.mrp > price ? item.mrp : null
    if (compareAt !== current.compareAtPrice) patch.compareAtPrice = compareAt
  }
  if (typeof item.stock === "number") {
    const quantity = Math.max(0, item.stock - Math.max(0, pending) - Math.max(0, safetyStock))
    if (quantity !== current.stockQuantity) patch.stockQuantity = quantity
    const available = quantity > 0 && item.active !== false
    if (available !== current.isAvailable) patch.isAvailable = available
  } else if (item.active === false && current.isAvailable) patch.isAvailable = false

  const facts: MenuItemDetails = {}
  if (item.code && item.code !== current.details.sku) facts.sku = item.code
  if (item.barcode && item.barcode !== current.details.barcode) facts.barcode = item.barcode
  if (item.hsn && item.hsn !== current.details.hsn) facts.hsn = item.hsn
  if (typeof item.gst === "number" && item.gst !== current.details.gst) facts.gst = item.gst
  if (item.unit && item.unit !== current.details.unit) facts.unit = item.unit
  if (Object.keys(facts).length) patch.details = { ...current.details, ...facts }

  return Object.keys(patch).length ? patch : null
}

/**
 * A new Tany product for an ERP item the shop does not have yet. It goes live at once, in its group's category, with the
 * ERP's price, MRP, stock and tax facts; the owner adds a photo when they like. An item without a selling price stays hidden
 * (marked awaitingPrice) so nothing is ever sold at ₹0, and the sync publishes it when the ERP gives it a price.
 */
export function newShopItem(item: ErpItem, categoryId: string | null = null): Omit<ShopItem, "id"> & { published: boolean; categoryId: string | null } {
  const price = item.price ?? 0
  const priced = price > 0
  return {
    name: item.name.slice(0, 200),
    price,
    compareAtPrice: item.mrp && item.mrp > price ? item.mrp : null,
    stockQuantity: typeof item.stock === "number" ? Math.max(0, item.stock) : null,
    isAvailable: item.active !== false && (typeof item.stock !== "number" || item.stock > 0),
    details: {
      sku: item.code,
      ...(item.barcode ? { barcode: item.barcode } : {}),
      ...(item.hsn ? { hsn: item.hsn } : {}),
      ...(typeof item.gst === "number" ? { gst: item.gst } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
      ...(priced ? {} : { awaitingPrice: true }),
    },
    published: priced,
    categoryId,
  }
}

/** The category name for an ERP group, or null when there is none. Tally's top group, "Primary", is not a category. */
export function categoryNameFor(group: string | undefined): string | null {
  const name = (group ?? "").trim().replace(/\s+/g, " ").slice(0, 40).trim()
  return name.length >= 2 && name.toLowerCase() !== "primary" ? name : null
}

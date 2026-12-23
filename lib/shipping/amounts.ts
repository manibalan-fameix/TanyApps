/**
 * What Shiprocket prints on the label and invoice for an order: each item with the shop's own SKU, HSN and GST rate, and the
 * coupon, delivery and other charges apart, adding up to exactly what the shopper paid (which a COD courier collects). Pure.
 */
import type { MenuItemDetails } from "../db/schema/menu"
import type { OrderLine } from "../db/schema/restaurant"

export type LabelItem = { name: string; sku: string; units: number; price: number; hsn?: string; taxRate?: number }

export type LabelAmounts = {
  items: LabelItem[]
  /** The items at the prices above: Shiprocket expects it to equal their sum. */
  subTotal: number
  discount: number
  shipping: number
  /** The rest the shopper paid (a tip, rounding). */
  other: number
}

type Order = { lines: OrderLine[]; discount: number; deliveryFee: number; gst: number; total: number }

/** The shop's code for the item, else a short one from Tany's id: Tany's own long id means nothing to the shop. */
const skuOf = (line: OrderLine, d: MenuItemDetails | undefined) => (d?.sku || d?.barcode || line.itemId.replace(/-/g, "").slice(0, 10).toUpperCase()).slice(0, 50)

export function labelAmounts(order: Order, details: Map<string, MenuItemDetails>): LabelAmounts {
  const included = order.lines.some((l) => l.gstIncluded)
  // GST charged on top goes into each item's price, so the label shows what the shopper paid for it.
  const baseSum = order.lines.reduce((n, l) => n + l.price * l.qty, 0)
  const extraGst = included || baseSum === 0 ? 0 : Math.max(0, order.gst)
  const items = order.lines.map((l) => {
    const d = details.get(l.itemId)
    const price = Math.round((l.price + (extraGst * l.price) / baseSum) * 100) / 100
    const rate = l.gstRate ?? d?.gst
    return {
      name: (l.portion ? `${l.name} (${l.portion})` : l.name).slice(0, 200),
      sku: skuOf(l, d),
      units: l.qty,
      price,
      ...(d?.hsn ? { hsn: d.hsn.slice(0, 20) } : {}),
      ...(rate !== undefined && rate > 0 ? { taxRate: rate } : {}),
    }
  })
  const subTotal = Math.round(items.reduce((n, i) => n + i.price * i.units, 0) * 100) / 100
  const shipping = Math.max(0, order.deliveryFee)
  let discount = Math.max(0, order.discount)
  // Whatever is left (a tip, rounding from spreading the GST) keeps the label's total equal to the order's.
  let other = Math.round((order.total - (subTotal - discount + shipping)) * 100) / 100
  if (other < 0) {
    discount = Math.round((discount - other) * 100) / 100
    other = 0
  }
  return { items, subTotal, discount, shipping, other }
}

/**
 * The parcel to suggest for an order and which delivery options to point the shop to. Pure, so it can be tested and shared by
 * the order page (server) and the courier box (client).
 */
import type { ShippingPreferences } from "../db/schema/shipping"

export type Parcel = { weightKg: number; lengthCm: number; breadthCm: number; heightCm: number }

/** A folded garment in a mailer bag: about 300 g each, plus 100 g of packing. */
const PER_ITEM_KG = 0.3
const PACKING_KG = 0.1
const FIRST_BOX = { lengthCm: 20, breadthCm: 15, heightCm: 10 }

const tenth = (n: number) => Math.round(n * 10) / 10

/** The shop's usual box, with a weight that grows with the number of items. A first booking gets a small clothes parcel. */
export function suggestParcel(prefs: ShippingPreferences | null | undefined, items: number): Parcel {
  const count = Math.max(1, Math.round(items))
  if (prefs && prefs.weightPerItemKg > 0) {
    return { weightKg: Math.min(100, Math.max(0.1, tenth(prefs.weightPerItemKg * count))), lengthCm: prefs.lengthCm, breadthCm: prefs.breadthCm, heightCm: prefs.heightCm }
  }
  return { weightKg: Math.min(100, tenth(PER_ITEM_KG * count + PACKING_KG)), ...FIRST_BOX }
}

/** What to remember from a booking. */
export function preferencesFrom(parcel: Parcel, items: number, courierName: string, quick: boolean): ShippingPreferences {
  return { lengthCm: parcel.lengthCm, breadthCm: parcel.breadthCm, heightCm: parcel.heightCm, weightPerItemKg: Math.round((parcel.weightKg / Math.max(1, items)) * 1000) / 1000, courierName: courierName.slice(0, 80), quick }
}

export type ShipOption = {
  /** Unique in one answer: `c<courier id>` for a courier, `q<n>` for a Quick rider. */
  key: string
  /** Shiprocket's courier id; none for a Quick rider, which Shiprocket assigns itself. */
  courierId: number | null
  name: string
  rate: number
  /** As Shiprocket words it: a date for a courier, "about 1 h" for a rider. */
  days: string
  /** For comparing speed: days, a fraction of a day for a rider. Null when Shiprocket gave none. */
  etaDays: number | null
  quick: boolean
  /** The part of `rate` that is Shiprocket's cash-on-delivery fee (a share of the amount collected); 0 when paid online. */
  codFee?: number
}

export type Picks = { cheapest: string | null; fastest: string | null; usual: string | null }

/** The cheapest, the fastest (cheaper wins a tie) and the one the shop booked last time, by key. */
export function pickOptions(options: ShipOption[], usualName?: string | null): Picks {
  if (options.length === 0) return { cheapest: null, fastest: null, usual: null }
  const cheapest = [...options].sort((a, b) => a.rate - b.rate || (a.etaDays ?? 99) - (b.etaDays ?? 99))[0]
  const timed = options.filter((o) => o.etaDays !== null)
  const fastest = timed.length ? [...timed].sort((a, b) => a.etaDays! - b.etaDays! || a.rate - b.rate)[0] : null
  const usual = usualName ? options.find((o) => o.name.toLowerCase() === usualName.toLowerCase()) : undefined
  return { cheapest: cheapest.key, fastest: fastest?.key ?? null, usual: usual?.key ?? null }
}

/** Puts the picked options first (usual, cheapest, fastest), then the rest cheapest first. */
export function orderOptions(options: ShipOption[], picks: Picks): ShipOption[] {
  const top = [picks.usual, picks.cheapest, picks.fastest].filter((k, i, all): k is string => k !== null && all.indexOf(k) === i)
  return [...top.map((k) => options.find((o) => o.key === k)!), ...options.filter((o) => !top.includes(o.key)).sort((a, b) => a.rate - b.rate)]
}

/** The order's pincode, or the last 6-digit number in its address when the field was left empty (addresses often end in one). */
export function pinOf(order: { pincode: string | null; address: string | null }): string | null {
  if (order.pincode && /^\d{6}$/.test(order.pincode.trim())) return order.pincode.trim()
  return (order.address ?? "").match(/\b\d{6}\b/g)?.at(-1) ?? null
}

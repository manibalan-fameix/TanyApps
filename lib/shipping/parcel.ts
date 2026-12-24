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
  /** Shown but cannot be chosen, and why (a rider for an order still to be paid in cash). */
  unavailable?: string
}

export type Picks = { cheapest: string | null; fastest: string | null; usual: string | null }

/** The cheapest, the fastest (cheaper wins a tie) and the one the shop booked last time, by key. */
export function pickOptions(all: ShipOption[], usualName?: string | null): Picks {
  const options = all.filter((o) => !o.unavailable)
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

/**
 * Locality names to look the customer's area up by on the map when they shared no location, most specific first (the
 * map finds single names, not whole addresses). Never the first part (a name, building or house), a landmark, or
 * anything with a number in it, so only the area leaves Tany, not who lives there. At most three, as each is a call.
 */
export function localityQueries(address: string | null): string[] {
  const parts = (address ?? "")
    .split(",")
    .map((p) => p.trim().replace(/\s+/g, " "))
    .slice(1)
    .filter((p) => p.length > 2 && !/\d/.test(p) && !/^(near|opp|opposite|behind|beside|next to|landmark)\b/i.test(p) && !/^(india|chennai|bangalore|bengaluru|hyderabad|mumbai|delhi|kolkata|tamil nadu|kerala|karnataka|andhra pradesh|telangana|maharashtra|puducherry)$/i.test(p))
  return [...new Set(parts)].slice(0, 3)
}

/** The order's pincode, or the last 6-digit number in its address when the field was left empty (addresses often end in one). */
export function pinOf(order: { pincode: string | null; address: string | null }): string | null {
  if (order.pincode && /^\d{6}$/.test(order.pincode.trim())) return order.pincode.trim()
  return (order.address ?? "").match(/\b\d{6}\b/g)?.at(-1) ?? null
}

/**
 * Where to centre the courier popup's route map, and how far to zoom, so both points fit in the part of the map
 * that shows. Google's embed draws a from/to card at the top that cannot be turned off, so the popup crops the top
 * `cropPx` of the frame; left to itself the embed fits the route to the whole frame and the top point falls under
 * that crop. Sized for a small box (360 × 220 px, about the smallest the popup shows), with a quarter left free
 * because roads bend outside the straight line between the two points.
 */
export function embedView(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  { width = 360, height = 220, cropPx = 96 } = {},
): { lat: number; lng: number; zoom: number } {
  const midLat = (from.lat + to.lat) / 2
  const cos = Math.cos((midLat * Math.PI) / 180)
  const dLng = Math.max(Math.abs(from.lng - to.lng), 0.002)
  const dLat = Math.max(Math.abs(from.lat - to.lat), 0.002)
  const fit = Math.min(Math.log2((width * 0.75 * 360) / (256 * dLng)), Math.log2((height * 0.75 * 360 * cos) / (256 * dLat)))
  const zoom = Math.max(3, Math.min(16, Math.floor(fit)))
  // The frame's centre sits half the crop above the centre of what shows, so move the map's centre north by that much.
  const degPerPx = (360 * cos) / (256 * 2 ** zoom)
  const round = (n: number) => Math.round(n * 1e5) / 1e5
  return { lat: round(midLat + (cropPx / 2) * degPerPx), lng: round((from.lng + to.lng) / 2), zoom }
}

/** Couriers weigh a box by its size too: length × width × height in cm, divided by 5,000 (Shiprocket's divisor). */
export function volumetricKg(p: Parcel): number {
  return Math.round(((p.lengthCm * p.breadthCm * p.heightCm) / 5000) * 100) / 100
}

/** What the courier charges for: the heavier of the real and the size weight, rounded up to the next half kilo. */
export function chargeableKg(p: Parcel): number {
  return Math.ceil(Math.max(p.weightKg, volumetricKg(p)) * 2 - 1e-9) / 2
}

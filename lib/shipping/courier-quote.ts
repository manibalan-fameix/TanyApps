/**
 * What a shopper pays for a parcel sent beyond the shop's own delivery area: the cheapest courier in the shop's own
 * Shiprocket account, for the shop's usual box with this many items, priced live (cash on delivery adds Shiprocket's fee).
 * Server only. Null when the shop has no working Shiprocket account or pickup address, or no courier reaches the pincode.
 */
import { couriersFor, pickupLocations } from "./shiprocket-api"
import { getShippingAccount, withShiprocket } from "./store"
import { suggestParcel } from "./parcel"

export type CourierQuote = { fee: number; /** Shiprocket's delivery estimate, as it words it (e.g. "Dec 29, 2026"). */ days: string }

/** Whether the shop can send parcels by courier at all: a connected Shiprocket account with a pickup address chosen. */
export async function canShip(dealerId: string): Promise<boolean> {
  const account = await getShippingAccount(dealerId).catch(() => null)
  return Boolean(account && account.status === "connected" && account.pickupLocation)
}

// The same pincode, box and payment asked again within a few minutes gets the same answer, so typing and the order itself do not call Shiprocket twice.
const cache = new Map<string, { at: number; quote: CourierQuote | null }>()
const FRESH_MS = 10 * 60_000

export async function courierQuote(dealerId: string, q: { toPincode: string; items: number; cod: boolean; value: number }): Promise<CourierQuote | null> {
  if (!/^[1-9]\d{5}$/.test(q.toPincode)) return null
  const account = await getShippingAccount(dealerId).catch(() => null)
  if (!account || account.status !== "connected" || !account.pickupLocation) return null
  const parcel = suggestParcel(account.preferences, Math.max(1, q.items))
  // The value is rounded to the nearest ₹100 for the cache: Shiprocket's COD fee moves only a little with it.
  const key = [dealerId, account.pickupLocation, q.toPincode, parcel.weightKg, q.cod ? 1 : 0, q.cod ? Math.round(q.value / 100) : 0].join("|")
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.quote
  const quote = await withShiprocket(dealerId, async (token) => {
    const pickup = (await pickupLocations(token)).find((l) => l.name === account.pickupLocation)
    if (!pickup?.pincode) return null
    const { couriers } = await couriersFor(token, { from: pickup.pincode, to: q.toPincode, weightKg: parcel.weightKg, cod: q.cod, value: q.value })
    const cheapest = couriers[0]
    return cheapest && cheapest.rate > 0 ? { fee: cheapest.rate, days: cheapest.days } : null
  }).catch(() => null)
  if (cache.size > 500) cache.clear()
  cache.set(key, { at: Date.now(), quote })
  return quote
}

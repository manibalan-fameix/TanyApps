/**
 * Shiprocket's seller API (https://apidocs.shiprocket.in), called with a shop's own API user. Shiprocket has no sign-in for
 * platforms, so each shop creates an API user in its own panel (Settings → API → Add New API User) and Tany signs in with it.
 * A token lasts 10 days. Nothing here touches the database: lib/shipping/store.ts keeps the account and its token.
 */
import { safeErrorMessage } from "../core/safe-error"

const BASE = "https://apiv2.shiprocket.in/v1/external"
/** Shiprocket says 10 days (240 hours). Tany renews a day early. */
export const TOKEN_LIFE_MS = 9 * 24 * 60 * 60 * 1000

export class ShiprocketError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = "ShiprocketError"
  }
  /** The API user's password changed, or the user was switched off. */
  get signedOut() {
    return this.status === 401 || this.status === 403
  }
}

/** Shiprocket's own words for what went wrong, without anything private from the request. */
function messageOf(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as { message?: unknown; errors?: unknown }
    if (b.errors && typeof b.errors === "object") {
      const first = Object.values(b.errors as Record<string, unknown>).flat()[0]
      if (typeof first === "string") return first.slice(0, 200)
    }
    if (typeof b.message === "string" && b.message) return b.message.slice(0, 200)
  }
  return `Shiprocket answered ${status}.`
}

async function call<T>(path: string, init: { method?: "GET" | "POST"; token?: string; body?: unknown } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    })
  } catch (error) {
    throw new ShiprocketError(`Could not reach Shiprocket (${safeErrorMessage(error, 80)}).`, 0)
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) throw new ShiprocketError(messageOf(body, res.status), res.status)
  return body as T
}

export async function login(email: string, password: string): Promise<string> {
  const body = await call<{ token?: string }>("/auth/login", { body: { email, password } })
  if (!body.token) throw new ShiprocketError("Shiprocket did not return a token.", 502)
  return body.token
}

export type PickupLocation = { name: string; address: string; city: string; pincode: string; phone: string; active: boolean; /** Where Shiprocket has the address on the map; null when not set. */ pin: Pin | null }

/** The pickup addresses saved in the shop's Shiprocket panel (Settings → Pickup Addresses). */
export async function pickupLocations(token: string): Promise<PickupLocation[]> {
  const body = await call<{ data?: { shipping_address?: Record<string, unknown>[] } }>("/settings/company/pickup", { token })
  return (body.data?.shipping_address ?? []).map((p) => ({
    name: String(p.pickup_location ?? ""),
    address: String(p.address ?? ""),
    city: String(p.city ?? ""),
    pincode: String(p.pin_code ?? ""),
    phone: String(p.phone ?? ""),
    // 2 = verified and in use, 1 = added; anything Shiprocket lists can be tried.
    active: Number(p.status ?? 1) !== 0,
    pin: pinFrom(p.lat, p.long),
  }))
}

function pinFrom(lat: unknown, lng: unknown): Pin | null {
  const a = Number(lat)
  const b = Number(lng)
  // India only, and never 0,0 (Shiprocket's empty value).
  return Number.isFinite(a) && Number.isFinite(b) && a > 6 && a < 38 && b > 68 && b < 98 ? { lat: a, lng: b } : null
}

export type Courier = { id: number; name: string; rate: number; days: string; /** Days to deliver, a fraction for a rider; null when not given. */ etaDays: number | null; /** Cash-on-delivery fee inside `rate`. */ codFee?: number }

const num = (v: unknown): number | null => {
  const n = Number(v)
  return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n >= 0 ? n : null
}

export type Pin = { lat: number; lng: number }

/**
 * Couriers that can carry this parcel between the two pincodes, cheapest first, and the one Shiprocket recommends. With `quick`
 * (the shop's and the customer's map pins) Shiprocket answers with its local same-day riders instead (Shiprocket Quick).
 */
export async function couriersFor(token: string, q: { from: string; to: string; weightKg: number; cod: boolean; /** The order's value: Shiprocket's COD fee is a share of it, so without it the price comes back too low. */ value?: number; quick?: { from: Pin; to: Pin } }): Promise<{ couriers: Courier[]; recommended: number | null }> {
  const params = new URLSearchParams({ pickup_postcode: q.from, delivery_postcode: q.to, weight: String(q.weightKg), cod: q.cod ? "1" : "0" })
  if (q.value && q.value > 0) params.set("declared_value", String(Math.round(q.value)))
  if (q.quick) {
    params.set("is_new_hyperlocal", "1")
    params.set("lat_from", String(q.quick.from.lat))
    params.set("long_from", String(q.quick.from.lng))
    params.set("lat_to", String(q.quick.to.lat))
    params.set("long_to", String(q.quick.to.lng))
  }
  const body = await call<{ data?: { available_courier_companies?: Record<string, unknown>[]; recommended_courier_company_id?: number } | Record<string, unknown>[] }>(`/courier/serviceability/?${params}`, { token })
  // Quick answers with a plain list (courier_name, rates, etd_hours, distance) and no courier id: Shiprocket assigns its rider itself.
  if (Array.isArray(body.data)) {
    const riders = body.data.map((r, i) => {
      const hours = num(r.etd_hours)
      return { id: -(i + 1), name: String(r.courier_name ?? "Shiprocket Quick"), rate: Math.round(Number(r.rates ?? r.rate ?? 0)), days: hours !== null ? `about ${hours} h` : String(r.etd ?? ""), etaDays: hours !== null ? hours / 24 : null }
    })
    return { couriers: riders.sort((a, b) => a.rate - b.rate), recommended: riders[0]?.id ?? null }
  }
  const couriers = (body.data?.available_courier_companies ?? [])
    .map((c) => ({ id: Number(c.courier_company_id), name: String(c.courier_name ?? ""), rate: Math.round(Number(c.rate ?? c.freight_charge ?? 0)), days: String(c.etd ?? c.estimated_delivery_days ?? ""), etaDays: num(c.estimated_delivery_days), codFee: Math.round(num(c.cod_charges) ?? 0) }))
    .filter((c) => Number.isFinite(c.id) && c.id > 0)
    .sort((a, b) => a.rate - b.rate)
  return { couriers, recommended: body.data?.recommended_courier_company_id ?? null }
}

/** What is left in the shop's Shiprocket wallet, in rupees. Null when Shiprocket does not say. */
export async function walletBalance(token: string): Promise<number | null> {
  try {
    const body = await call<{ data?: { balance_amount?: string | number } }>("/account/details/wallet-balance", { token })
    const n = Number(body.data?.balance_amount)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

/** City and state for an Indian pincode, from Shiprocket's own list. Null when it does not know the pincode. */
export async function placeOf(token: string, pincode: string): Promise<{ city: string; state: string } | null> {
  try {
    const body = await call<{ postcode_details?: { city?: string; state?: string } }>(`/open/postcode/details?postcode=${encodeURIComponent(pincode)}`, { token })
    const d = body.postcode_details
    return d?.city && d.state ? { city: d.city, state: d.state } : null
  } catch {
    return null
  }
}

export type NewShiprocketOrder = {
  /** Tany's order code: Shiprocket shows it as the channel order id and sends it back in tracking updates. */
  orderCode: string
  orderDate: Date
  pickupLocation: string
  name: string
  phone: string
  address: string
  city: string
  state: string
  pincode: string
  items: { name: string; sku: string; units: number; price: number; hsn?: string; taxRate?: number }[]
  cod: boolean
  /** The items at their prices; the coupon, delivery and anything else apart, as the label and invoice show them. */
  subTotal: number
  discount?: number
  shipping?: number
  other?: number
  weightKg: number
  lengthCm: number
  breadthCm: number
  heightCm: number
  /** The customer's map pin: required by Shiprocket for a Quick (hyperlocal) shipment. */
  drop?: Pin
}

const istStamp = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 16).replace("T", " ")

/** Creates the order in the shop's Shiprocket account. It is not booked with a courier until `assignAwb`. */
export async function createOrder(token: string, o: NewShiprocketOrder): Promise<{ orderId: string; shipmentId: string }> {
  const [first, ...rest] = o.name.trim().split(/\s+/)
  const body = await call<{ order_id?: number | string; shipment_id?: number | string }>("/orders/create/adhoc", {
    token,
    body: {
      order_id: o.orderCode,
      order_date: istStamp(o.orderDate),
      pickup_location: o.pickupLocation,
      billing_customer_name: first || o.name,
      billing_last_name: rest.join(" "),
      billing_address: o.address,
      billing_city: o.city,
      billing_pincode: o.pincode,
      billing_state: o.state,
      billing_country: "India",
      billing_phone: o.phone.replace(/\D/g, "").slice(-10),
      shipping_is_billing: true,
      order_items: o.items.map((i) => ({ name: i.name.slice(0, 200), sku: i.sku.slice(0, 50), units: i.units, selling_price: i.price, ...(i.hsn ? { hsn: i.hsn } : {}), ...(i.taxRate ? { tax: i.taxRate } : {}) })),
      payment_method: o.cod ? "COD" : "Prepaid",
      sub_total: o.subTotal,
      ...(o.discount ? { total_discount: o.discount } : {}),
      ...(o.shipping ? { shipping_charges: o.shipping } : {}),
      ...(o.other ? { transaction_charges: o.other } : {}),
      length: o.lengthCm,
      breadth: o.breadthCm,
      height: o.heightCm,
      weight: o.weightKg,
      ...(o.drop ? { latitude: o.drop.lat, longitude: o.drop.lng } : {}),
    },
  })
  if (!body.order_id || !body.shipment_id) throw new ShiprocketError("Shiprocket did not create the shipment. Check the pickup address in Shiprocket.", 502)
  return { orderId: String(body.order_id), shipmentId: String(body.shipment_id) }
}

/**
 * Books the shipment with a courier (Shiprocket's pick when `courierId` is missing; always so for Quick, which has no courier ids)
 * and pays for it from the shop's wallet. A failure still answers HTTP 200, so the body decides.
 */
export async function assignAwb(token: string, shipmentId: string, courierId?: number): Promise<{ awb: string; courierName: string }> {
  const body = await call<{ awb_assign_status?: number; status_code?: number; message?: string; response?: { data?: { awb_code?: string; courier_name?: string; awb_assign_error?: string } } }>("/courier/assign/awb", {
    token,
    body: { shipment_id: Number(shipmentId), ...(courierId ? { courier_id: courierId } : {}) },
  })
  const data = body.response?.data
  if (body.status_code === 350) throw new ShiprocketError("Your Shiprocket wallet is too low for this shipment. Recharge it in Shiprocket, then try again.", 422)
  if (body.awb_assign_status !== 1 || !data?.awb_code) throw new ShiprocketError(data?.awb_assign_error || body.message || "No courier took this shipment. Check your Shiprocket wallet balance.", 422)
  return { awb: data.awb_code, courierName: data.courier_name ?? "" }
}

/** Asks the courier to collect. Returns the date Shiprocket gives, if any. */
export async function requestPickup(token: string, shipmentId: string): Promise<string | null> {
  const body = await call<{ response?: { pickup_scheduled_date?: string } }>("/courier/generate/pickup", { token, body: { shipment_id: [Number(shipmentId)] } })
  return body.response?.pickup_scheduled_date ?? null
}

export async function labelUrl(token: string, shipmentId: string): Promise<string | null> {
  const body = await call<{ label_url?: string }>("/courier/generate/label", { token, body: { shipment_id: [Number(shipmentId)] } })
  return body.label_url && /^https:\/\//.test(body.label_url) ? body.label_url : null
}

export async function cancelOrder(token: string, externalOrderId: string): Promise<void> {
  await call("/orders/cancel", { token, body: { ids: [Number(externalOrderId)] } })
}

export type Tracking = { status: string; events: { at: string; status: string; location?: string }[] }

export async function track(token: string, awb: string): Promise<Tracking | null> {
  const body = await call<{ tracking_data?: { shipment_track?: { current_status?: string }[]; shipment_track_activities?: Record<string, unknown>[] | null } }>(
    `/courier/track/awb/${encodeURIComponent(awb)}`,
    { token },
  )
  const t = body.tracking_data
  const status = t?.shipment_track?.[0]?.current_status
  if (!status) return null
  return {
    status,
    events: (t?.shipment_track_activities ?? []).slice(0, 30).map((a) => ({ at: String(a.date ?? ""), status: String(a["sr-status-label"] ?? a.activity ?? ""), location: a.location ? String(a.location) : undefined })),
  }
}

/** Where a courier status puts the parcel, in Tany's own few words. */
export function stageOf(status: string): "booked" | "in_transit" | "delivered" | "cancelled" | "returned" {
  const s = status.toUpperCase().replace(/_/g, " ").trim()
  if (s.startsWith("RTO") || s.includes("RETURN")) return "returned"
  if (s.includes("CANCEL")) return "cancelled"
  if (s === "DELIVERED") return "delivered"
  if (/PICKED UP|IN TRANSIT|SHIPPED|OUT FOR DELIVERY|REACHED|UNDELIVERED|DELAYED|MISROUTED/.test(s)) return "in_transit"
  return "booked"
}

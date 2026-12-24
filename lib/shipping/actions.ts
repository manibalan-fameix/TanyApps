"use server"

import { eq, inArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { audit } from "../core/audit"
import { industrySession } from "../core/guards"
import { rateLimit } from "../core/rate-limit"
import { safeErrorMessage } from "../core/safe-error"
import { menuItems, orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { pincodeCentre, reverseGeocode, searchPlaces } from "../core/geo/geocode"
import { moveOrder } from "../restaurant/order-moves"
import { readServiceArea } from "../restaurant/service-area"
import { ORDER_INDUSTRIES } from "../verticals"
import {
  assignAwb,
  cancelOrder,
  couriersFor,
  createOrder,
  labelUrl,
  pickupLocations,
  placeOf,
  walletBalance,
  requestPickup,
  ShiprocketError,
  stageOf,
  track,
  type Courier,
  type Pin,
  type PickupLocation,
} from "./shiprocket-api"
import { labelAmounts } from "./amounts"
import { localityQueries, orderOptions, pickOptions, pinOf, preferencesFrom, suggestParcel, type Parcel, type Picks, type ShipOption } from "./parcel"
import { getShippingAccount, recordShipment, savePreferences, shipmentsOf, updateShipment, withShiprocket } from "./store"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const uuid = z.string().uuid()
const session = () => industrySession(ORDER_INDUSTRIES)

/** Shiprocket's own message when it is about the request, a plain one otherwise. Never the password or token. */
const failed = (error: unknown, doing: string): { ok: false; error: string } => {
  if (error instanceof ShiprocketError && error.status !== 0 && error.status < 500) return { ok: false, error: error.message }
  console.error(`shiprocket ${doing} failed: ${safeErrorMessage(error)}`)
  return { ok: false, error: `Could not ${doing} with Shiprocket right now. Please try again.` }
}

async function shippable(dealerId: string, orderId: string) {
  if (!uuid.safeParse(orderId).success) return { error: "Order not found." } as const
  const [order] = await scopedDb(dealerId).orders.select(eq(orders.id, orderId), { limit: 1 })
  if (!order) return { error: "Order not found." } as const
  if (order.fulfilment !== "delivery") return { error: "Only delivery orders can be sent by courier." } as const
  return { order } as const
}

const live = (s: { stage: string }) => s.stage !== "cancelled"

type QuickPins = {
  from: Pin
  to: Pin
  /** The drop pin was found from the address, not shared by the customer. */ approx: boolean
}

/**
 * Shiprocket Quick (a local rider) needs both map pins. Pickup: the Shiprocket pickup address's own pin, as Shiprocket Quick
 * uses, else the shop's pin from Settings → Location. Drop: the customer's shared location, else the area of the address
 * found on the map (locality and pincode only), else the middle of the pincode. Null when either cannot be had.
 */
async function quickPins(
  dealer: { serviceArea: unknown },
  order: {
    latitude: number | null
    longitude: number | null
    address: string | null
    pincode: string | null
  },
  pickup: PickupLocation | null | undefined,
): Promise<QuickPins | null> {
  const shop = readServiceArea(dealer.serviceArea)
  const from = pickup?.pin ?? (shop ? { lat: shop.lat, lng: shop.lng } : null)
  if (!from) return null
  if (order.latitude !== null && order.longitude !== null)
    return {
      from,
      to: { lat: order.latitude, lng: order.longitude },
      approx: false,
    }
  const pin = pinOf(order)
  const centre = pin ? await pincodeCentre(pin) : null
  // A locality with the same name elsewhere in India is not taken: same pincode, or within 8 km of its middle.
  const near = (p: { lat: number; lng: number; pincode: string }) => (pin && p.pincode ? p.pincode === pin : centre ? kmBetween(centre, p) <= 8 : !pin)
  for (const q of localityQueries(order.address)) {
    const found = (await searchPlaces(q)).find(near)
    if (found) return { from, to: { lat: found.lat, lng: found.lng }, approx: true }
  }
  return centre ? { from, to: centre, approx: true } : null
}

const parcelSchema = z.object({
  weightKg: z.coerce.number().min(0.05, "Enter the parcel weight.").max(100, "Shiprocket takes up to 100 kg."),
  lengthCm: z.coerce.number().min(0.5).max(300),
  breadthCm: z.coerce.number().min(0.5).max(300),
  heightCm: z.coerce.number().min(0.5).max(300),
})

/** The pincode and what the courier must collect, for quoting and booking. */
function payment(o: { paymentMethod: string; paymentStatus: string }) {
  return { cod: o.paymentMethod === "cod" && o.paymentStatus !== "paid" }
}

/** The order as the courier will carry it, shown beside the prices (and when there are none). */
export type CourierOrder = {
  code: string
  name: string
  phone: string
  address: string
  pincode: string
  /** Each line as the customer ordered it: unit price in rupees, and the item's photo when it has one. */
  items: { name: string; qty: number; price: number; photo: string | null }[]
  total: number
  cod: boolean
  /** What the customer wrote on the order (like "Please pack as a gift"); empty when nothing. */
  note: string
}

/** No prices, but the order is shown, and `needs` says what the shop can fill in on the spot. */
export type QuoteFailure = { ok: false; error: string; order?: CourierOrder; needs?: "pincode" | "address" }

type OrderRow = typeof orders.$inferSelect

async function courierOrder(dealerId: string, order: OrderRow): Promise<CourierOrder> {
  const ids = [...new Set(order.lines.map((l) => l.itemId).filter(Boolean))]
  const items = ids.length ? await scopedDb(dealerId).menuItems.select(inArray(menuItems.id, ids)) : []
  const photoOf = new Map(items.flatMap((i) => (i.imageUrl ? [[i.id, i.imageUrl] as const] : [])))
  return {
    code: order.code,
    name: order.customerName,
    phone: order.customerPhone,
    address: order.address ?? "",
    pincode: pinOf(order) ?? "",
    items: order.lines.map((l) => ({ name: l.portion ? `${l.name} (${l.portion})` : l.name, qty: l.qty, price: l.price, photo: photoOf.get(l.itemId) ?? null })),
    total: order.total,
    cod: payment(order).cod,
    note: order.note.trim(),
  }
}

export type ShipQuote = {
  /** Picked options first (usual, cheapest, fastest), then the rest cheapest first. */
  options: ShipOption[]
  picks: Picks
  /** The parcel the prices are for: what the shop sent, or the suggestion from its usual box. */
  parcel: Parcel
  city: string
  state: string
  pickupPincode: string
  /** Where the parcel is collected: the Shiprocket pickup address, or the shop's own pin while none is chosen. */
  pickupName: string
  /** The pickup's street address, as saved in Shiprocket. Empty while none is chosen. */
  pickupAddress: string
  /** The order as the courier will carry it. */
  order: CourierOrder
  /** The two map pins: pickup, and the drop the shop can move. `approx` when the drop was found from the address. */
  map: { from: Pin; to: Pin; approx: boolean } | null
  /** Rupees left in the shop's Shiprocket wallet, which pays for the booking; null when Shiprocket did not say. */
  wallet: number | null
  /** No Shiprocket pickup address is chosen yet, so prices are from the shop's own pin and booking waits for one. */
  previewOnly: boolean
  /** Why no same-day rider is offered, when the shop could have one. */
  quickNote: string | null
}

const toOption = (c: Courier, quick: boolean, i: number): ShipOption => ({ key: quick ? `q${i}` : `c${c.id}`, courierId: quick ? null : c.id, name: c.name, rate: c.rate, days: c.days, etaDays: c.etaDays, quick, ...(c.codFee ? { codFee: c.codFee } : {}) })

/** As the crow flies (haversine); the road is longer. */
function kmBetween(a: Pin, b: Pin): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

const itemCount = (order: { lines: { qty: number }[] }) => order.lines.reduce((n, l) => n + l.qty, 0)

/**
 * Every way this order's parcel can go, priced: the couriers, and Shiprocket Quick's same-day riders when both map pins are known,
 * asked together. Without a parcel the shop's usual box is used, so a packed order can be priced the moment it is opened.
 */
export async function quoteShipment(orderId: string, parcel?: unknown): Promise<Result<{ quote: ShipQuote }> | QuoteFailure> {
  const s = await session()
  if (!s) return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`ship-quote:${s.dealer.id}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Wait a few minutes." }
  const found = await shippable(s.dealer.id, orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { order } = found
  const shown = await courierOrder(s.dealer.id, order)
  const fail = (error: string, needs?: QuoteFailure["needs"]): QuoteFailure => ({
    ok: false,
    error,
    order: shown,
    ...(needs ? { needs } : {}),
  })
  const toPin = pinOf(order)
  if (!order.address?.trim()) return fail("This order has no delivery address. Enter it to get prices.", "address")
  if (!toPin) return fail("This order has no 6-digit pincode. Enter the customer's pincode to get prices.", "pincode")
  const account = await getShippingAccount(s.dealer.id)
  if (!account) return fail("Connect your Shiprocket account in Settings → Shipping first.")
  const p = parcelSchema.safeParse(parcel ?? suggestParcel(account.preferences, itemCount(order)))
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the parcel size and weight.")
  try {
    return await withShiprocket(s.dealer.id, async (token) => {
      // Until a Shiprocket pickup address is chosen, prices come from the shop's own pin (Settings → Location), so the owner sees them at once.
      const pickup = account.pickupLocation ? (await pickupLocations(token)).find((l) => l.name === account.pickupLocation) : null
      const pins = await quickPins(s.dealer, order, pickup)
      const shopPin = readServiceArea(s.dealer.serviceArea)
      const fromPincode = pickup?.pincode || (!account.pickupLocation && shopPin ? ((await reverseGeocode(shopPin.lat, shopPin.lng))?.pincode ?? "") : "")
      if (!fromPincode)
        return fail(
          account.pickupLocation
            ? "Your pickup address is no longer in Shiprocket. Choose another in Settings → Shipping."
            : "Set your shop's pin in Settings → Location, or a pickup address in Settings → Shipping.",
        )
      const ask = {
        from: fromPincode,
        to: toPin,
        weightKg: p.data.weightKg,
        cod: payment(order).cod,
        value: order.total,
      }
      const [couriers, riders, place, wallet] = await Promise.all([
        couriersFor(token, ask).then((r) => r.couriers.slice(0, 8)),
        // A rider that cannot be had now (night, too far) only leaves Quick out; couriers still show.
        // Riders take only prepaid parcels (Shiprocket finds none for cash on delivery), so they are priced as prepaid.
        pins
          ? couriersFor(token, { ...ask, cod: false, quick: pins })
              .then((r) => r.couriers.slice(0, 3))
              .catch(() => [])
          : Promise.resolve([] as Courier[]),
        placeOf(token, toPin),
        walletBalance(token),
      ])
      const options = [
        ...couriers.map((c, i) => toOption(c, false, i)),
        ...riders.map((c, i) => ({
          ...toOption(c, true, i),
          ...(payment(order).cod
            ? {
                unavailable: "Riders don't collect cash. Take the payment online first, or choose a courier.",
              }
            : {}),
        })),
      ]
      if (options.length === 0) return fail(`No courier delivers from ${fromPincode} to ${toPin} for this parcel. Check the customer's pincode.`, "pincode")
      const picks = pickOptions(options, account.preferences?.courierName)
      return {
        ok: true as const,
        quote: {
          options: orderOptions(options, picks),
          picks,
          parcel: p.data,
          city: place?.city ?? "",
          state: place?.state ?? "",
          pickupPincode: fromPincode,
          pickupName: pickup ? [pickup.name, pickup.city].filter(Boolean).join(", ") : "Your shop's pin",
          pickupAddress: pickup ? [pickup.address, pickup.city, pickup.pincode].filter(Boolean).join(", ") : "",
          order: shown,
          map: pins,
          wallet,
          previewOnly: !pickup,
          quickNote: !pins
            ? "Same-day riders need the pickup and the customer's address on the map, and this address could not be found."
            : riders.length === 0
              ? "No same-day rider is free for this trip right now."
              : pins.approx
                ? "Rider price is from the area of the customer's address. The rider gets the full address and phone."
                : null,
        },
      }
    })
  } catch (error) {
    return { ...failed(error, "check couriers"), order: shown }
  }
}

const addressSchema = z.object({
  pincode: z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit pincode."),
  address: z.string().trim().max(400).optional(),
})

/**
 * Fills in the customer's pincode (and the address, when the order has none) from the Book courier page, so an order taken
 * without them can still go by courier. The address is only written when the order has none; a typed one never replaces it.
 */
export async function setDeliveryAddress(orderId: string, input: unknown): Promise<Result> {
  const s = await session()
  if (!s) return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`ship-address:${s.dealer.id}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Wait a few minutes." }
  const found = await shippable(s.dealer.id, orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { order } = found
  if (order.status === "cancelled" || order.status === "completed") return { ok: false, error: "This order is closed." }
  const a = addressSchema.safeParse(input)
  if (!a.success) return { ok: false, error: a.error.issues[0]?.message ?? "Check the address." }
  const hasAddress = Boolean(order.address?.trim())
  if (!hasAddress && (a.data.address ?? "").length < 8) return { ok: false, error: "Enter the delivery address." }
  const db = scopedDb(s.dealer.id)
  await db.orders.update({ pincode: a.data.pincode, ...(hasAddress ? {} : { address: a.data.address }), updatedAt: new Date() }, eq(orders.id, order.id))
  await audit(db, { actorType: "user", actorId: s.userId, action: "order.address", entity: "order", entityId: order.id, diff: { pincode: a.data.pincode, address: hasAddress ? "kept" : "added" } })
  revalidatePath("/orders")
  return { ok: true }
}

const bookSchema = parcelSchema.extend({
  /** A Quick rider option carries a negative id: Shiprocket picks the rider itself, so none is sent. */
  courierId: z.coerce.number().int().optional(),
  /** The option's name, remembered as the shop's usual when Shiprocket does not name the courier back. */
  name: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2, "Enter the customer's city.").max(60),
  state: z.string().trim().min(2, "Enter the customer's state.").max(60),
  quick: z.boolean().optional(),
})

/**
 * Books the order with a courier in the shop's own Shiprocket account: creates the order there, takes an AWB (paid from the
 * shop's Shiprocket wallet), asks for a pickup and fetches the label. A step after the AWB that fails does not undo the booking.
 */
export async function shipOrder(orderId: string, input: unknown): Promise<Result> {
  const s = await session()
  if (!s) return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`ship-book:${s.dealer.id}`, 20, 10 * 60_000))) return { ok: false, error: "Too many tries. Wait a few minutes." }
  const found = await shippable(s.dealer.id, orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { order } = found
  if (order.status === "cancelled" || order.status === "completed") return { ok: false, error: "This order is closed." }
  const b = bookSchema.safeParse(input)
  if (!b.success)
    return {
      ok: false,
      error: b.error.issues[0]?.message ?? "Check the details.",
    }
  const toPin = pinOf(order)
  if (!order.address || !toPin)
    return {
      ok: false,
      error: "This order has no delivery address and pincode.",
    }
  const earlier = await shipmentsOf(s.dealer.id, order.id)
  if (earlier.some(live)) return { ok: false, error: "This order already has a shipment." }
  const account = await getShippingAccount(s.dealer.id)
  if (!account?.pickupLocation)
    return {
      ok: false,
      error: "Choose your pickup address in Settings → Shipping first.",
    }

  let pins: QuickPins | null = null
  if (b.data.quick && payment(order).cod)
    return {
      ok: false,
      error: "A same-day rider does not collect cash. Take the payment online first, or book a courier.",
    }
  if (b.data.quick) {
    const pickup = await withShiprocket(s.dealer.id, async (token) => (await pickupLocations(token)).find((l) => l.name === account.pickupLocation)).catch(
      () => null,
    )
    pins = await quickPins(s.dealer, order, pickup)
    if (!pins)
      return {
        ok: false,
        error: "A same-day rider needs the pickup and the customer's address on the map. Book a courier instead.",
      }
  }

  // The shop's own SKU, HSN and GST rate for each item, for the label and invoice Shiprocket prints.
  const ids = [...new Set(order.lines.map((l) => l.itemId))].filter((id) => uuid.safeParse(id).success)
  const products = ids.length ? await scopedDb(s.dealer.id).menuItems.select(inArray(menuItems.id, ids)) : []
  const amounts = labelAmounts(order, new Map(products.map((m) => [m.id, m.details ?? {}])))

  let created: { orderId: string; shipmentId: string } | null = null
  try {
    created = await withShiprocket(s.dealer.id, (token) =>
      createOrder(token, {
        // The same Tany order shipped again after a cancel needs a new id in Shiprocket.
        orderCode: earlier.length === 0 ? order.code : `${order.code}-${earlier.length + 1}`,
        orderDate: order.createdAt,
        pickupLocation: account.pickupLocation,
        name: order.customerName,
        phone: order.customerPhone,
        address: order.address!,
        city: b.data.city,
        state: b.data.state,
        pincode: toPin,
        items: amounts.items,
        cod: payment(order).cod,
        subTotal: amounts.subTotal,
        discount: amounts.discount,
        shipping: amounts.shipping,
        other: amounts.other,
        weightKg: b.data.weightKg,
        lengthCm: b.data.lengthCm,
        breadthCm: b.data.breadthCm,
        heightCm: b.data.heightCm,
        ...(pins ? { drop: pins.to } : {}),
      }),
    )
    const awb = await withShiprocket(s.dealer.id, (token) =>
      assignAwb(token, created!.shipmentId, b.data.courierId && b.data.courierId > 0 ? b.data.courierId : undefined),
    )
    await recordShipment(s.dealer.id, {
      orderId: order.id,
      provider: "shiprocket",
      externalOrderId: created.orderId,
      externalShipmentId: created.shipmentId,
      awb: awb.awb,
      courierName: awb.courierName,
      status: "AWB ASSIGNED",
      stage: "booked",
    })
    // Remembered for the next order: the box, the weight per item and the courier. A failure here does not undo the booking.
    await savePreferences(s.dealer.id, preferencesFrom(b.data, itemCount(order), awb.courierName || b.data.name || "", Boolean(pins))).catch(() => {})
    // Booking a courier means the parcel is packed.
    if (order.status === "preparing")
      await moveOrder(s.dealer.id, order, {
        status: "ready",
        updatedAt: new Date(),
      }).catch(() => {})
    await audit(scopedDb(s.dealer.id), {
      actorType: "user",
      actorId: s.userId,
      action: "shipment.book",
      entity: "order",
      entityId: order.id,
      diff: {
        provider: "shiprocket",
        quick: Boolean(pins),
        awb: awb.awb,
        courier: awb.courierName,
      },
    })
  } catch (error) {
    // An order created in Shiprocket without an AWB is kept there for the shop, and remembered here so it is not created twice.
    if (created)
      await recordShipment(s.dealer.id, {
        orderId: order.id,
        provider: "shiprocket",
        externalOrderId: created.orderId,
        externalShipmentId: created.shipmentId,
        status: "NEW",
        stage: "cancelled",
      }).catch(() => {})
    revalidatePath(`/orders/${order.id}`)
    return failed(error, "book the courier")
  }

  // Best effort: the parcel is booked; the courier can still be asked from Shiprocket.
  const [shipment] = await shipmentsOf(s.dealer.id, order.id)
  await withShiprocket(s.dealer.id, async (token) => {
    const asked = await requestPickup(token, created!.shipmentId)
      .then(() => true)
      .catch((error) => (console.error(`shiprocket pickup failed: ${safeErrorMessage(error)}`), false))
    if (asked && shipment)
      await updateShipment(s.dealer.id, shipment.id, {
        status: "PICKUP SCHEDULED",
      })
  }).catch(() => {})
  revalidatePath("/orders")
  revalidatePath(`/orders/${order.id}`)
  return { ok: true }
}

async function liveShipment(s: NonNullable<Awaited<ReturnType<typeof session>>> | null, orderId: string) {
  if (!s) return { error: "Please sign in again." } as const
  if (!uuid.safeParse(orderId).success) return { error: "Order not found." } as const
  const shipment = (await shipmentsOf(s.dealer.id, orderId)).find(live)
  if (!shipment) return { error: "This order has no shipment." } as const
  return { s, shipment } as const
}

/** Cancels the shipment in Shiprocket (the courier charge goes back to the shop's wallet there). The Tany order stays open. */
export async function cancelShipment(orderId: string): Promise<Result> {
  const found = await liveShipment(await session(), orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { s, shipment } = found
  if (shipment.stage !== "booked") return { ok: false, error: "The courier has already picked this up. Cancel it in Shiprocket, which may treat it as a return." }
  try {
    await withShiprocket(s.dealer.id, (token) => cancelOrder(token, shipment.externalOrderId))
  } catch (error) {
    return failed(error, "cancel the shipment")
  }
  await updateShipment(s.dealer.id, shipment.id, { status: "CANCELED", stage: "cancelled" })
  await audit(scopedDb(s.dealer.id), { actorType: "user", actorId: s.userId, action: "shipment.cancel", entity: "order", entityId: orderId, diff: { awb: shipment.awb } })
  revalidatePath(`/orders/${orderId}`)
  return { ok: true }
}

/**
 * A fresh link to the parcel's label from Shiprocket, for printing. Not kept: the label shows the shopper's name, phone and
 * address, and anyone with the link can open it, so it lives only in Shiprocket and in the shop's own browser.
 */
export async function labelLink(orderId: string): Promise<Result<{ url: string }>> {
  const found = await liveShipment(await session(), orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { s, shipment } = found
  if (!(await rateLimit(`ship-label:${s.dealer.id}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Wait a few minutes." }
  try {
    const url = await withShiprocket(s.dealer.id, (token) => labelUrl(token, shipment.externalShipmentId))
    if (!url) return { ok: false, error: "Shiprocket has no label for this parcel yet. Try again in a minute." }
    return { ok: true, url }
  } catch (error) {
    return failed(error, "get the label")
  }
}

/** Asks Shiprocket where the parcel is now. */
export async function refreshShipment(orderId: string): Promise<Result> {
  const found = await liveShipment(await session(), orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { s, shipment } = found
  try {
    await withShiprocket(s.dealer.id, async (token) => {
      const t = shipment.awb ? await track(token, shipment.awb).catch(() => null) : null
      if (t) await updateShipment(s.dealer.id, shipment.id, { status: t.status, stage: stageOf(t.status), events: t.events })
    })
  } catch (error) {
    return failed(error, "get the tracking")
  }
  revalidatePath(`/orders/${orderId}`)
  return { ok: true }
}

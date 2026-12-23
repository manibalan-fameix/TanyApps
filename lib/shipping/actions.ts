"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { audit } from "../core/audit"
import { industrySession } from "../core/guards"
import { rateLimit } from "../core/rate-limit"
import { safeErrorMessage } from "../core/safe-error"
import { orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { reverseGeocode } from "../core/geo/geocode"
import { readServiceArea } from "../restaurant/service-area"
import { ORDER_INDUSTRIES } from "../verticals"
import { assignAwb, cancelOrder, couriersFor, createOrder, labelUrl, pickupLocations, placeOf, requestPickup, ShiprocketError, stageOf, track, type Courier, type Pin } from "./shiprocket-api"
import { getShippingAccount, recordShipment, shipmentsOf, updateShipment, withShiprocket } from "./store"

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

/**
 * Shiprocket Quick (a local rider today) needs both map pins: the shop's from Settings → Location and the customer's from the order.
 * Null when either is missing, so only couriers are offered.
 */
function quickPins(dealer: { serviceArea: unknown }, order: { latitude: number | null; longitude: number | null }): { from: Pin; to: Pin } | null {
  const shop = readServiceArea(dealer.serviceArea)
  if (!shop || order.latitude === null || order.longitude === null) return null
  return { from: { lat: shop.lat, lng: shop.lng }, to: { lat: order.latitude, lng: order.longitude } }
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

export type ShipQuote = {
  couriers: Courier[]
  recommended: number | null
  city: string
  state: string
  pickupPincode: string
  /** No Shiprocket pickup address is chosen yet, so prices are from the shop's own pin and booking waits for one. */
  previewOnly: boolean
}

/** Couriers that can take this order's parcel, with their price, and the city and state Shiprocket has for the customer's pincode. */
export async function quoteShipment(orderId: string, parcel: unknown, quick = false): Promise<Result<{ quote: ShipQuote }>> {
  const s = await session()
  if (!s) return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`ship-quote:${s.dealer.id}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Wait a few minutes." }
  const found = await shippable(s.dealer.id, orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { order } = found
  const p = parcelSchema.safeParse(parcel)
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the parcel size and weight." }
  if (!order.pincode || !/^\d{6}$/.test(order.pincode)) return { ok: false, error: "This order has no 6-digit pincode, so a courier cannot be booked." }
  const account = await getShippingAccount(s.dealer.id)
  if (!account) return { ok: false, error: "Connect your Shiprocket account in Settings → Shipping first." }
  const pins = quick ? quickPins(s.dealer, order) : null
  if (quick && !pins) return { ok: false, error: "Quick needs your shop's pin (Settings → Location) and the customer's pin on this order." }
  try {
    return await withShiprocket(s.dealer.id, async (token) => {
      // Until a Shiprocket pickup address is chosen, prices come from the shop's own pin (Settings → Location), so the owner sees them at once.
      const pickup = account.pickupLocation ? (await pickupLocations(token)).find((l) => l.name === account.pickupLocation) : null
      const shopPin = readServiceArea(s.dealer.serviceArea)
      const fromPincode = pickup?.pincode || (!account.pickupLocation && shopPin ? ((await reverseGeocode(shopPin.lat, shopPin.lng))?.pincode ?? "") : "")
      if (!fromPincode)
        return { ok: false as const, error: account.pickupLocation ? "Your pickup address is no longer in Shiprocket. Choose another in Settings → Shipping." : "Set your shop's pin in Settings → Location, or a pickup address in Settings → Shipping." }
      const previewOnly = !pickup
      const [{ couriers, recommended }, place] = await Promise.all([couriersFor(token, { from: fromPincode, to: order.pincode!, weightKg: p.data.weightKg, cod: payment(order).cod, ...(pins ? { quick: pins } : {}) }), placeOf(token, order.pincode!)])
      if (couriers.length === 0) return { ok: false as const, error: pins ? "No Quick rider serves this trip right now. Try a courier instead." : `No courier delivers from ${fromPincode} to ${order.pincode} for this parcel.` }
      return { ok: true as const, quote: { couriers: couriers.slice(0, 8), recommended, city: place?.city ?? "", state: place?.state ?? "", pickupPincode: fromPincode, previewOnly } }
    })
  } catch (error) {
    return failed(error, "check couriers")
  }
}

const bookSchema = parcelSchema.extend({
  /** A Quick rider option carries a negative id: Shiprocket picks the rider itself, so none is sent. */
  courierId: z.coerce.number().int().optional(),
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
  if (!b.success) return { ok: false, error: b.error.issues[0]?.message ?? "Check the details." }
  if (!order.address || !order.pincode) return { ok: false, error: "This order has no delivery address and pincode." }
  const earlier = await shipmentsOf(s.dealer.id, order.id)
  if (earlier.some(live)) return { ok: false, error: "This order already has a shipment." }
  const account = await getShippingAccount(s.dealer.id)
  if (!account?.pickupLocation) return { ok: false, error: "Choose your pickup address in Settings → Shipping first." }

  const pins = b.data.quick ? quickPins(s.dealer, order) : null
  if (b.data.quick && !pins) return { ok: false, error: "Quick needs your shop's pin (Settings → Location) and the customer's pin on this order." }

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
        pincode: order.pincode!,
        items: order.lines.map((l) => ({ name: l.portion ? `${l.name} (${l.portion})` : l.name, sku: l.itemId, units: l.qty, price: l.price })),
        cod: payment(order).cod,
        subTotal: order.total,
        weightKg: b.data.weightKg,
        lengthCm: b.data.lengthCm,
        breadthCm: b.data.breadthCm,
        heightCm: b.data.heightCm,
        ...(pins ? { drop: pins.to } : {}),
      }),
    )
    const awb = await withShiprocket(s.dealer.id, (token) => assignAwb(token, created!.shipmentId, b.data.courierId && b.data.courierId > 0 ? b.data.courierId : undefined))
    await recordShipment(s.dealer.id, { orderId: order.id, provider: "shiprocket", externalOrderId: created.orderId, externalShipmentId: created.shipmentId, awb: awb.awb, courierName: awb.courierName, status: "AWB ASSIGNED", stage: "booked" })
    await audit(scopedDb(s.dealer.id), { actorType: "user", actorId: s.userId, action: "shipment.book", entity: "order", entityId: order.id, diff: { provider: "shiprocket", quick: Boolean(pins), awb: awb.awb, courier: awb.courierName } })
  } catch (error) {
    // An order created in Shiprocket without an AWB is kept there for the shop, and remembered here so it is not created twice.
    if (created) await recordShipment(s.dealer.id, { orderId: order.id, provider: "shiprocket", externalOrderId: created.orderId, externalShipmentId: created.shipmentId, status: "NEW", stage: "cancelled" }).catch(() => {})
    revalidatePath(`/orders/${order.id}`)
    return failed(error, "book the courier")
  }

  // Best effort: the parcel is booked; staff can ask for these again.
  const [shipment] = await shipmentsOf(s.dealer.id, order.id)
  await withShiprocket(s.dealer.id, async (token) => {
    await requestPickup(token, created!.shipmentId).catch((error) => console.error(`shiprocket pickup failed: ${safeErrorMessage(error)}`))
    const url = await labelUrl(token, created!.shipmentId).catch(() => null)
    if (url && shipment) await updateShipment(s.dealer.id, shipment.id, { labelUrl: url, status: "PICKUP SCHEDULED" })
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

/** Asks Shiprocket where the parcel is now, and gets the label if there was none. */
export async function refreshShipment(orderId: string): Promise<Result> {
  const found = await liveShipment(await session(), orderId)
  if ("error" in found) return { ok: false, error: found.error! }
  const { s, shipment } = found
  try {
    await withShiprocket(s.dealer.id, async (token) => {
      const [t, url] = await Promise.all([shipment.awb ? track(token, shipment.awb).catch(() => null) : null, shipment.labelUrl ? shipment.labelUrl : labelUrl(token, shipment.externalShipmentId).catch(() => null)])
      await updateShipment(s.dealer.id, shipment.id, { ...(t ? { status: t.status, stage: stageOf(t.status), events: t.events } : {}), ...(url ? { labelUrl: url } : {}) })
    })
  } catch (error) {
    return failed(error, "get the tracking")
  }
  revalidatePath(`/orders/${orderId}`)
  return { ok: true }
}

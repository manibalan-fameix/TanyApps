import { msg } from "../i18n/translate.ts"
import { z } from "zod"

/** The shop's offer to monthly-grocery subscribers, applied to every monthly order when it is created. */
export const monthlyOfferSchema = z.object({
  /** Off by default: a shop opts in, and only then does the store show the Monthly page. */
  enabled: z.boolean().default(false),
  /** Percent taken off the monthly bill. */
  percentOff: z.number().int().min(0).max(50).default(5),
  /** Cap on the discount per order, in whole rupees. Null means no cap. */
  maxDiscount: z.number().int().min(1).max(100_000).nullable().default(null),
  /** Delivery is free on monthly orders. */
  freeDelivery: z.boolean().default(true),
})
export type MonthlyOffer = z.infer<typeof monthlyOfferSchema>

export const orderSettingsSchema = z.object({
  monthly: monthlyOfferSchema.default(() => monthlyOfferSchema.parse({})),
  acceptingOrders: z.boolean().default(true),
  delivery: z.boolean().default(true),
  pickup: z.boolean().default(true),
  dineIn: z.boolean().default(false),
  /** The business goes to the customer at a time they pick (TanyExpert). */
  visit: z.boolean().default(false),
  /** Whole rupees. */
  /** GST added on top of the items (after any coupon), as a percent. Shown as its own line on every bill. */
  gstPercent: z.number().min(0).max(28).default(5),
  deliveryFee: z.number().int().min(0).max(5000).default(0),
  freeDeliveryAbove: z.number().int().min(0).max(1_000_000).nullable().default(null),
  minOrder: z.number().int().min(0).max(1_000_000).default(0),
  /** Pay at the door or counter. */
  acceptCod: z.boolean().default(true),
  /** Pay in advance with Razorpay. Only offered once payouts are connected. */
  acceptOnline: z.boolean().default(true),
})
export type OrderSettings = z.infer<typeof orderSettingsSchema>

/** What a restaurant gets until its owner changes anything. Unknown or damaged stored values fall back to this. */
export function readOrderSettings(stored: unknown): OrderSettings {
  const parsed = orderSettingsSchema.safeParse(stored ?? {})
  return parsed.success ? parsed.data : orderSettingsSchema.parse({})
}

export const FULFILMENTS = ["delivery", "pickup", "dine_in", "visit"] as const
export type Fulfilment = (typeof FULFILMENTS)[number]
export const FULFILMENT_LABEL: Record<Fulfilment, string> = {
  delivery: msg("Delivery"),
  pickup: msg("Pickup"),
  dine_in: msg("Dine in"),
  visit: msg("Home visit"),
}

/** Whether the order happens at the customer's address, so it needs one: something delivered, or someone visiting. */
export const atCustomerPlace = (f: string): boolean => f === "delivery" || f === "visit"

const isEnabled = (s: OrderSettings, f: Fulfilment): boolean => ({ delivery: s.delivery, pickup: s.pickup, dine_in: s.dineIn, visit: s.visit })[f]

export function enabledFulfilments(s: OrderSettings): Fulfilment[] {
  return FULFILMENTS.filter((f) => isEnabled(s, f))
}

export const PAYMENT_METHODS = ["cod", "online"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/**
 * The ways a guest can pay right now, best first: online (when the owner accepts it and payouts are connected), then
 * cash. The first one is what the checkout selects by default.
 */
export function paymentOptions(s: OrderSettings, onlineAvailable: boolean): PaymentMethod[] {
  const out: PaymentMethod[] = []
  if (s.acceptOnline && onlineAvailable) out.push("online")
  if (s.acceptCod) out.push("cod")
  return out.length ? out : ["cod"]
}

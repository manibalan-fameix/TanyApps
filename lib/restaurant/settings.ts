import { msg } from "../i18n/translate.ts"
import { z } from "zod"

import { tableRulesSchema } from "../tables/settings.ts"
import { takesVisits, worksOnline } from "../verticals"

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
  /** Table booking (TanyEats). Has its own page, so the ordering form never changes it. */
  tables: tableRulesSchema.default(() => tableRulesSchema.parse({})),
  acceptingOrders: z.boolean().default(true),
  delivery: z.boolean().default(true),
  pickup: z.boolean().default(true),
  dineIn: z.boolean().default(false),
  /** The business goes to the customer at a time they pick (TanyExpert). */
  visit: z.boolean().default(false),
  /** The work is done online and sent to the customer (an influencer). */
  online: z.boolean().default(false),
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

/**
 * A business's settings. How a professional takes bookings (at the customer's place, or online) follows the kind of professional they
 * are now, so changing the type in Business details is all it takes.
 */
export function dealerOrderSettings(dealer: { industry: string; businessType?: string | null; orderSettings: unknown }): OrderSettings {
  const s = readOrderSettings(dealer.orderSettings)
  if (!takesVisits(dealer.industry)) return s
  const online = worksOnline(dealer.industry, dealer.businessType)
  return { ...s, delivery: false, pickup: false, dineIn: false, visit: !online, online, ...(online ? { deliveryFee: 0, freeDeliveryAbove: null } : {}) }
}

export const FULFILMENTS = ["delivery", "pickup", "dine_in", "visit", "online"] as const
export type Fulfilment = (typeof FULFILMENTS)[number]
export const FULFILMENT_LABEL: Record<Fulfilment, string> = {
  delivery: msg("Delivery"),
  pickup: msg("Pickup"),
  dine_in: msg("Dine in"),
  visit: msg("Home visit"),
  online: msg("Online"),
}

/** Whether the order happens at the customer's address, so it needs one: something delivered, or someone visiting. */
export const atCustomerPlace = (f: string): boolean => f === "delivery" || f === "visit"

/** Whether the order is a booking with a professional (TanyExpert), so screens say "booking" and not "order". */
export const isBooking = (f: string): boolean => f === "visit" || f === "online"

const isEnabled = (s: OrderSettings, f: Fulfilment): boolean => ({ delivery: s.delivery, pickup: s.pickup, dine_in: s.dineIn, visit: s.visit, online: s.online })[f]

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

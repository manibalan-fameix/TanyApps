import { getVertical } from "./verticals"

export const PLAN_KEYS = ["free", "starter", "growth", "pro", "scale"] as const
export type PlanKey = (typeof PLAN_KEYS)[number]

export type PlanConfig = {
  label: string
  /** Maximum cars with status `live` at once. */
  maxLiveCars: number
  whiteLabel: boolean
  customDomain: boolean
  /** "Add a car by voice". Growth and above. */
  voiceEntry: boolean
  /** Automatic WhatsApp order or booking updates to customers, from the business's own number. Growth and above. */
  whatsappUpdates: boolean
  /** The AI assistant in the backend that answers questions about the business and makes changes after a tap, by chat or voice. Pro and above. */
  assistant: boolean
  /** Monthly price in rupees. Null for plans that are not sold in the self-serve flow. */
  monthlyPrice: number | null
}

/** Paid plans, the ones bought through Razorpay. The free plan is never sold and needs no payment method. */
export const SELLABLE_PLAN_KEYS = ["starter", "growth", "pro"] as const
export type SellablePlanKey = (typeof SELLABLE_PLAN_KEYS)[number]
/** What a new dealer can start on: the free plan first, then the paid ones. */
export const SIGNUP_PLAN_KEYS = ["free", ...SELLABLE_PLAN_KEYS] as const
export type SignupPlanKey = (typeof SIGNUP_PLAN_KEYS)[number]
export const FREE_PLAN_KEY = "free" satisfies PlanKey
export const isFreePlan = (key: string) => key === FREE_PLAN_KEY
export const BILLING_CYCLES = ["monthly", "yearly"] as const
export type BillingCycle = (typeof BILLING_CYCLES)[number]

/** Every paid plan starts with a free trial of this many days. The free plan has no trial: it never expires. */
export const TRIAL_DAYS = 30
/** A branch added to a business is always on a paid plan, with a shorter trial to set it up. */
export const BRANCH_TRIAL_DAYS = 7
/** A yearly plan is billed for this many months: the twelfth is free. */
export const YEARLY_PAID_MONTHS = 11

/** Monthly price in rupees for a plan, for this kind of business: its own price if it has one, else the shared plan table's. */
export function monthlyPriceFor(industry: string, key: SellablePlanKey): number {
  return getVertical(industry).planPrices?.[key] ?? (PLANS[key].monthlyPrice as number)
}

/** Months paid for a year of a plan, for this kind of business. */
export function yearlyMonthsFor(industry: string): number {
  return getVertical(industry).yearlyPaidMonths ?? YEARLY_PAID_MONTHS
}

/** Price in rupees for one billing period, for this kind of business. */
export function priceFor(industry: string, key: SellablePlanKey, cycle: BillingCycle): number {
  const monthly = monthlyPriceFor(industry, key)
  return cycle === "yearly" ? monthly * yearlyMonthsFor(industry) : monthly
}

/** Price in rupees for one billing period on the shared plan table (cars and experts). */
export function planPrice(key: SellablePlanKey, cycle: BillingCycle): number {
  const monthly = PLANS[key].monthlyPrice as number
  return cycle === "yearly" ? monthly * YEARLY_PAID_MONTHS : monthly
}

// Live-car cap, feature flags and the price shown at onboarding.
export const PLANS: Record<PlanKey, PlanConfig> = {
  free: { label: "Free", maxLiveCars: 5, whiteLabel: false, customDomain: false, voiceEntry: false, whatsappUpdates: false, assistant: false, monthlyPrice: 0 },
  starter: { label: "Starter", maxLiveCars: 25, whiteLabel: false, customDomain: false, voiceEntry: false, whatsappUpdates: false, assistant: false, monthlyPrice: 2999 },
  growth: { label: "Growth", maxLiveCars: 50, whiteLabel: false, customDomain: false, voiceEntry: true, whatsappUpdates: true, assistant: false, monthlyPrice: 4999 },
  pro: { label: "Pro", maxLiveCars: 100, whiteLabel: true, customDomain: true, voiceEntry: true, whatsappUpdates: true, assistant: true, monthlyPrice: 8999 },
  scale: { label: "100+ cars", maxLiveCars: 1000, whiteLabel: true, customDomain: true, voiceEntry: true, whatsappUpdates: true, assistant: true, monthlyPrice: null },
}

/** Menu items a restaurant can list, per plan. Null means unlimited. Scale is not sold to restaurants, so it is unlimited too. */
export const RESTAURANT_MENU_LIMITS: Record<PlanKey, number | null> = {
  free: 50,
  starter: 200,
  growth: 500,
  pro: null,
  scale: null,
}

/** Products a retail shop can list, per plan. Shops carry far more lines than a menu has dishes. Null means unlimited. */
export const RETAIL_PRODUCT_LIMITS: Record<PlanKey, number | null> = {
  free: 100,
  starter: 1000,
  growth: 5000,
  pro: null,
  scale: null,
}

/** Services a professional can list, per plan. One person offers far fewer services than a shop has products. Null means unlimited. */
export const EXPERT_SERVICE_LIMITS: Record<PlanKey, number | null> = {
  free: 10,
  starter: 50,
  growth: 200,
  pro: null,
  scale: null,
}

/** Catalogue entries (dishes, products or services) a business may list on a plan. Null means unlimited. */
export const catalogueLimit = (industry: string, key: PlanKey): number | null => (industry === "retail" ? RETAIL_PRODUCT_LIMITS : industry === "experts" ? EXPERT_SERVICE_LIMITS : RESTAURANT_MENU_LIMITS)[key]
const catalogueWord = (industry: string) => (industry === "retail" ? "products" : industry === "experts" ? "services" : "menu items")

/** The headline limit of a plan, worded for the industry: "Up to 50 menu items" or "Up to 25 cars live at once". */
export function planLimitLabel(industry: string, key: PlanKey): string {
  switch (getVertical(industry).planLimit) {
    case "menu_items": {
      const max = catalogueLimit(industry, key)
      return max === null ? `Unlimited ${catalogueWord(industry)}` : `Up to ${max.toLocaleString("en-IN")} ${catalogueWord(industry)}`
    }
    case "vehicles": {
      const l = getVertical("cabs").cabLimits?.[key]
      return l ? `Up to ${l.vehicles} vehicles, ${l.drivers} drivers, ${l.bookingsPerMonth.toLocaleString("en-IN")} bookings a month` : "Not offered on this plan"
    }
    case "live_cars":
      return `Up to ${PLANS[key].maxLiveCars} cars live at once`
  }
}

/** What the free plan allows, finishing "Start free with ...": "up to 5 cars" or "up to 50 menu items". */
export function freeTierPhrase(industry: string): string {
  switch (getVertical(industry).planLimit) {
    case "menu_items":
      return `up to ${catalogueLimit(industry, "free")} ${catalogueWord(industry)}`
    case "vehicles":
      return "a starter fleet" // cabs has no free plan, so this is not shown
    case "live_cars":
      return `up to ${PLANS.free.maxLiveCars} cars`
  }
}

export function getPlan(key: string): PlanConfig {
  return PLANS[key as PlanKey] ?? PLANS.starter
}

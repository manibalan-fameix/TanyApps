import { eq, gte, inArray } from "drizzle-orm"

import { billingState, effectivePlanKey } from "../billing/state"
import { orders } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { adminUrl, shareUrl } from "../env"
import { BILLING_CYCLES, PLANS, SELLABLE_PLAN_KEYS, getPlan, priceFor, type SellablePlanKey } from "../plans"
import { rateLimit } from "../core/rate-limit"
import { vendorMembershipsByPhone, type VendorMembership } from "../tenant/vendor-by-phone"
import { catchUpWhatsAppLinks } from "./catch-up"

/**
 * What Tany's own WhatsApp number may say to a vendor about their account. Only the business's own facts, never a
 * customer's: no names, numbers, addresses or order contents, only counts. Billing and prices go to owners only; staff
 * see what they need to work (the store link, the plan name, open orders).
 *
 * This is the contract with the WhatsApp service (lib/messaging/tany-account.ts there). Add fields, never rename them.
 */
export type VendorDeskShop = {
  id: string
  name: string
  product: string
  role: "owner" | "staff"
  storeUrl: string
  plan: { key: string; label: string; cycle: string }
  /** Owners only. */
  billing?: {
    phase: ReturnType<typeof billingState>["phase"]
    /** The end of the trial or paid period, as YYYY-MM-DD in India time. */
    accessUntil: string | null
    daysLeft: number
    hasPaymentMethod: boolean
    paymentIssue: boolean
    cancelling: boolean
    nextPlan: { label: string; startsOn: string | null } | null
    billingUrl: string
  }
  /** Owners only: the plans they can pay for on WhatsApp, at this business's own prices (rupees). */
  prices?: { plan: SellablePlanKey; label: string; monthly: number; yearly: number }[]
  /** Businesses that take orders (TanyEats, TanyRetail, TanyExpert). */
  orders?: { today: number; open: number; waiting: number; ordersUrl: string }
}

export type VendorDeskAccount = { known: false } | { known: true; shops: VendorDeskShop[] }

const PRODUCT: Record<string, string> = { restaurants: "TanyEats", retail: "TanyRetail", motors: "TanyMotos", experts: "TanyExpert", cabs: "TanyCabs" }
const TAKES_ORDERS = new Set(["restaurants", "retail", "experts"])
const OPEN_STATUSES = ["new", "confirmed", "preparing", "ready", "out_for_delivery"]
const IST_MS = 330 * 60_000

/** YYYY-MM-DD in India time. */
export const indiaDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10)
/** Midnight today in India, as a real instant. */
const indiaMidnight = (now: Date) => new Date(Math.floor((now.getTime() + IST_MS) / 86_400_000) * 86_400_000 - IST_MS)

async function orderCounts(dealerId: string, now: Date) {
  const repo = scopedDb(dealerId).orders
  const [today, open, waiting] = await Promise.all([
    repo.count(gte(orders.createdAt, indiaMidnight(now))),
    repo.count(inArray(orders.status, OPEN_STATUSES)),
    repo.count(eq(orders.status, "new")),
  ])
  return { today, open, waiting, ordersUrl: adminUrl("/orders") }
}

async function shopFrom(m: VendorMembership, now: Date): Promise<VendorDeskShop> {
  const planKey = effectivePlanKey(m, now)
  const shop: VendorDeskShop = {
    id: m.dealerId,
    name: m.displayName,
    product: PRODUCT[m.industry] ?? "Tany",
    role: m.role,
    storeUrl: shareUrl(m.slug),
    plan: { key: planKey, label: getPlan(planKey).label, cycle: m.billingCycle },
  }
  if (m.role === "owner") {
    const state = billingState(m, now)
    const waitingPlan = m.nextPlan && m.nextPlan !== planKey ? m.nextPlan : null
    shop.billing = {
      phase: state.phase,
      accessUntil: state.accessUntil ? indiaDate(state.accessUntil) : null,
      daysLeft: state.daysLeft,
      hasPaymentMethod: state.hasPaymentMethod,
      paymentIssue: state.paymentIssue,
      cancelling: state.cancelling,
      nextPlan: waitingPlan ? { label: getPlan(waitingPlan).label, startsOn: m.nextPlanStartsAt ? indiaDate(m.nextPlanStartsAt) : null } : null,
      billingUrl: adminUrl("/settings/billing"),
    }
    // TanyCabs and TanyMotos sell the same plans; prices follow each kind of business (lib/plans).
    shop.prices = SELLABLE_PLAN_KEYS.map((plan) => ({
      plan,
      label: PLANS[plan].label,
      monthly: priceFor(m.industry, plan, BILLING_CYCLES[0]),
      yearly: priceFor(m.industry, plan, BILLING_CYCLES[1]),
    }))
  }
  if (TAKES_ORDERS.has(m.industry)) shop.orders = await orderCounts(m.dealerId, now)
  return shop
}

/** Everything the WhatsApp service may say to this number about its Tany account. */
export async function vendorDeskAccount(phone: string, now = new Date()): Promise<VendorDeskAccount> {
  let memberships = await vendorMembershipsByPhone(phone)
  if (!memberships.length) return { known: false }
  // An owner who just paid on a WhatsApp link sees the new plan in this answer, even if Razorpay's webhook is late or lost.
  // Razorpay is asked at most once a minute per business.
  const owned = memberships.filter((m) => m.role === "owner")
  const caught = await Promise.all(
    owned.map(async (m) => (await rateLimit(`vendor-desk-catch-up:${m.dealerId}`, 1, 60_000)) && (await catchUpWhatsAppLinks(m.dealerId, { now }).catch(() => false))),
  )
  if (caught.some(Boolean)) memberships = await vendorMembershipsByPhone(phone)
  return { known: true, shops: await Promise.all(memberships.map((m) => shopFrom(m, now))) }
}

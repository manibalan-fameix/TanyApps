import { and, eq, inArray, isNotNull } from "drizzle-orm"

import { unscopedDb } from "../db/client"
import { dealerUsers, dealers, userProductPhones, users } from "../db/schema"

/** A WhatsApp sender id ("919876543210") or a number in any common format, as E.164, or null when it is not a phone number. */
export function e164FromWhatsApp(value: string): string | null {
  const digits = value.replace(/[\s()+-]/g, "")
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null
}

export type VendorMembership = {
  dealerId: string
  role: "owner" | "staff"
  slug: string
  displayName: string
  industry: string
  plan: string
  billingCycle: string
  trialEndsAt: Date | null
  paidThrough: Date | null
  cancelRequestedAt: Date | null
  nextPlan: string | null
  nextBillingCycle: string | null
  nextPlanStartsAt: Date | null
  subscriptionId: string | null
  subscriptionStatus: string | null
  createdAt: Date
}

/**
 * The businesses a phone number belongs to, as owner or staff. A number counts when it is the person's sign-in number
 * (users.phone) or a number they verified for one product (user_product_phones, only for businesses of that product).
 * Owners come first, then the oldest business. At most `limit` businesses.
 */
export async function vendorMembershipsByPhone(phone: string, limit = 5): Promise<VendorMembership[]> {
  const [signIn, perProduct] = await Promise.all([
    unscopedDb.select({ userId: users.id }).from(users).where(eq(users.phone, phone)).limit(1),
    unscopedDb
      .select({ userId: userProductPhones.userId, industry: userProductPhones.industry })
      .from(userProductPhones)
      .where(and(eq(userProductPhones.phone, phone), isNotNull(userProductPhones.verifiedAt))),
  ])
  const signInUser = signIn[0]?.userId
  const userIds = [...new Set([signInUser, ...perProduct.map((r) => r.userId)].filter((id): id is string => !!id))]
  if (!userIds.length) return []

  const rows = await unscopedDb
    .select({
      userId: dealerUsers.userId,
      role: dealerUsers.role,
      dealerId: dealers.id,
      slug: dealers.slug,
      displayName: dealers.displayName,
      industry: dealers.industry,
      plan: dealers.plan,
      billingCycle: dealers.billingCycle,
      trialEndsAt: dealers.trialEndsAt,
      paidThrough: dealers.paidThrough,
      cancelRequestedAt: dealers.cancelRequestedAt,
      nextPlan: dealers.nextPlan,
      nextBillingCycle: dealers.nextBillingCycle,
      nextPlanStartsAt: dealers.nextPlanStartsAt,
      subscriptionId: dealers.subscriptionId,
      subscriptionStatus: dealers.subscriptionStatus,
      createdAt: dealers.createdAt,
    })
    .from(dealerUsers)
    .innerJoin(dealers, eq(dealers.id, dealerUsers.dealerId))
    .where(inArray(dealerUsers.userId, userIds))

  // A number verified for one product only reaches that product's businesses, unless it is also the sign-in number.
  const productsOf = new Map<string, Set<string>>()
  for (const r of perProduct) productsOf.set(r.userId, (productsOf.get(r.userId) ?? new Set()).add(r.industry))
  const reachable = rows.filter((r) => r.userId === signInUser || productsOf.get(r.userId)?.has(r.industry))

  const byDealer = new Map<string, VendorMembership>()
  for (const r of reachable) {
    const role = r.role === "owner" ? "owner" : "staff"
    const seen = byDealer.get(r.dealerId)
    if (seen && !(seen.role === "staff" && role === "owner")) continue
    byDealer.set(r.dealerId, {
      dealerId: r.dealerId, role, slug: r.slug, displayName: r.displayName, industry: r.industry, plan: r.plan, billingCycle: r.billingCycle,
      trialEndsAt: r.trialEndsAt, paidThrough: r.paidThrough, cancelRequestedAt: r.cancelRequestedAt, nextPlan: r.nextPlan,
      nextBillingCycle: r.nextBillingCycle, nextPlanStartsAt: r.nextPlanStartsAt, subscriptionId: r.subscriptionId,
      subscriptionStatus: r.subscriptionStatus, createdAt: r.createdAt,
    })
  }
  return [...byDealer.values()]
    .sort((a, b) => (a.role === b.role ? a.createdAt.getTime() - b.createdAt.getTime() : a.role === "owner" ? -1 : 1))
    .slice(0, limit)
}

/** The one business `phone` owns with this id, or null: payment links are for owners only. */
export async function ownedBusinessByPhone(phone: string, dealerId: string): Promise<VendorMembership | null> {
  const memberships = await vendorMembershipsByPhone(phone, 50)
  return memberships.find((m) => m.dealerId === dealerId && m.role === "owner") ?? null
}

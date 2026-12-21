import { eq } from "drizzle-orm"

import { cabLimitsFor } from "../cabs/limits"
import { cars } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { PLANS, type SellablePlanKey } from "../plans"
import { billingState } from "./state"
import type { DealerBilling } from "../tenant/billing"

/**
 * Why this business cannot move to `plan`, or null when it fits. A smaller plan must still hold the vehicles, drivers and
 * live cars the business already has. Shared by the billing page and the payment link sent on WhatsApp.
 */
export async function planChangeProblem(dealerId: string, industry: string, plan: SellablePlanKey): Promise<string | null> {
  const label = PLANS[plan].label
  const db = scopedDb(dealerId)
  if (industry === "cabs") {
    const limits = cabLimitsFor(plan)
    const [vehicleCount, driverCount] = await Promise.all([db.vehicles.count(), db.drivers.count()])
    if (limits && vehicleCount > limits.vehicles) return `You have ${vehicleCount} vehicles and ${label} allows ${limits.vehicles}. Remove ${vehicleCount - limits.vehicles} first.`
    if (limits && driverCount > limits.drivers) return `You have ${driverCount} drivers and ${label} allows ${limits.drivers}. Remove ${driverCount - limits.drivers} first.`
  }
  const cap = PLANS[plan].maxLiveCars
  const live = await db.cars.count(eq(cars.status, "live"))
  if (live > cap) {
    const extra = live - cap
    return `You have ${live} live cars and ${label} allows ${cap}. Mark or archive ${extra} ${extra === 1 ? "car" : "cars"} first.`
  }
  return null
}

/**
 * When the first charge of a new subscription to `plan` falls (unix seconds), or undefined to charge as soon as it is
 * authorised. An upgrade on a paid plan is charged now and takes effect at once; everything else waits for the period
 * already covered (the trial, or the paid period).
 */
export function subscriptionStartFor(dealer: DealerBilling, plan: SellablePlanKey, now = new Date()): number | undefined {
  const { accessUntil, hasAccess, phase } = billingState(dealer, now)
  const isUpgrade = phase === "active" && (PLANS[plan].monthlyPrice ?? 0) > (PLANS[dealer.plan as keyof typeof PLANS]?.monthlyPrice ?? 0)
  return hasAccess && accessUntil && !isUpgrade ? Math.floor(accessUntil.getTime() / 1000) : undefined
}

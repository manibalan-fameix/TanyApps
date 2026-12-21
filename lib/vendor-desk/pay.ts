import { planChangeProblem, subscriptionStartFor } from "../billing/checkout"
import { createSubscription } from "../billing/razorpay"
import { audit } from "../core/audit"
import { rateLimit } from "../core/rate-limit"
import { scopedDb } from "../db/scoped"
import { PLANS, priceFor, type BillingCycle, type SellablePlanKey } from "../plans"
import { getDealerBilling } from "../tenant/billing"
import { ownedBusinessByPhone } from "../tenant/vendor-by-phone"
import { indiaDate } from "./account"
import { WHATSAPP_LINK_ACTION } from "./catch-up"

export type VendorPayLink =
  | { ok: true; url: string; plan: string; cycle: BillingCycle; amount: number; firstChargeOn: string | null }
  | { ok: false; reason: "not_owner" | "limited" | "plan_does_not_fit" | "unavailable" | "failed"; message: string }

/**
 * A Razorpay link that starts `plan` for a business, sent on WhatsApp to its owner. It is the same subscription the billing
 * page creates (same plan, same start date, same notes), so the Razorpay webhook applies it the same way once the owner
 * authorises the payment method on Razorpay's own page. Nothing changes in Tany until then.
 */
export async function vendorPayLink(phone: string, dealerId: string, plan: SellablePlanKey, cycle: BillingCycle, now = new Date()): Promise<VendorPayLink> {
  const owned = await ownedBusinessByPhone(phone, dealerId)
  if (!owned) return { ok: false, reason: "not_owner", message: "Only the owner can pay for this business, from the number they sign in with." }
  // A link is a new Razorpay subscription each time: a handful an hour is plenty for a person.
  if (!(await rateLimit(`vendor-desk-pay:${dealerId}`, 5, 60 * 60_000))) return { ok: false, reason: "limited", message: "You asked for several payment links just now. Please use the last one, or try again in an hour." }
  const problem = await planChangeProblem(dealerId, owned.industry, plan)
  if (problem) return { ok: false, reason: "plan_does_not_fit", message: problem }
  const dealer = await getDealerBilling(dealerId)
  if (!dealer) return { ok: false, reason: "not_owner", message: "Only the owner can pay for this business, from the number they sign in with." }
  try {
    const startAt = subscriptionStartFor(dealer, plan, now)
    const sub = await createSubscription({ dealerId, industry: owned.industry, plan, cycle, startAt })
    if (!sub?.shortUrl) return { ok: false, reason: "unavailable", message: "Payments on WhatsApp are not available right now. You can pay from Settings → Billing in Tany." }
    // The record that lets Tany find this subscription again if Razorpay's webhook never arrives (./catch-up.ts).
    await audit(scopedDb(dealerId), { actorType: "system", actorId: "whatsapp-desk", action: WHATSAPP_LINK_ACTION, entity: "subscription", entityId: sub.subscriptionId, diff: { plan, cycle } })
    return { ok: true, url: sub.shortUrl, plan: PLANS[plan].label, cycle, amount: priceFor(owned.industry, plan, cycle), firstChargeOn: startAt ? indiaDate(new Date(startAt * 1000)) : null }
  } catch (error) {
    console.error(`vendor desk pay link failed: ${error instanceof Error ? error.message : "unknown"}`)
    return { ok: false, reason: "failed", message: "Could not create the payment link. Please try again in a few minutes, or pay from Settings → Billing in Tany." }
  }
}

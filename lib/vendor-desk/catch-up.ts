import { and, desc, eq, gt } from "drizzle-orm"

import { getSubscription, type RazorpaySubscription } from "../billing/razorpay"
import { applySubscription } from "../billing/service"
import { auditLog } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { getDealerBilling } from "../tenant/billing"

/** The audit entry written for each payment link sent on WhatsApp; its entity id is the Razorpay subscription id. */
export const WHATSAPP_LINK_ACTION = "billing.whatsapp_link"
const PAID = new Set(["authenticated", "active"])

/**
 * A payment link sent on WhatsApp has no Checkout callback: only Razorpay's webhook tells Tany it was paid. If that webhook
 * is lost, nothing else knew the subscription (the daily reconcile job only asks about the one on the business), so a paying
 * owner would keep the old plan. This asks Razorpay about the business's recent links and applies the newest one that was
 * authorised, through applySubscription, exactly as the webhook would. Read-only towards Razorpay, safe to repeat.
 *
 * Answers true when a link was applied now.
 */
export async function catchUpWhatsAppLinks(
  dealerId: string,
  opts: { now?: Date; withinMs?: number; max?: number; fetchSubscription?: (id: string) => Promise<RazorpaySubscription | null> } = {},
): Promise<boolean> {
  const now = opts.now ?? new Date()
  const since = new Date(now.getTime() - (opts.withinMs ?? 48 * 3_600_000))
  const links = await scopedDb(dealerId).auditLog.select(and(eq(auditLog.action, WHATSAPP_LINK_ACTION), gt(auditLog.at, since)), {
    orderBy: [desc(auditLog.at)],
    limit: opts.max ?? 3,
  })
  if (!links.length) return false
  const dealer = await getDealerBilling(dealerId)
  if (!dealer) return false
  const fetchSubscription = opts.fetchSubscription ?? getSubscription
  for (const link of links) {
    // Already the business's subscription: the webhook (or an earlier catch-up) got there, and the reconcile job follows it.
    if (link.entityId === dealer.subscriptionId) return false
    const sub = await fetchSubscription(link.entityId)
    if (!sub || !PAID.has(sub.status)) continue
    // The subscription's own notes must name this business, or applySubscription leaves it alone and the next link is tried.
    const { applied } = await applySubscription(sub, dealerId)
    if (applied || (await getDealerBilling(dealerId))?.subscriptionId === sub.id) return true
  }
  return false
}

/**
 * Tells a showroom's phones and computers that somebody asked about a car, even when Tany is closed on them. Works like new-order
 * alerts: sent right after the lead is saved, tried again by the vendor-messages job for a quarter of an hour, and never in the buyer's way.
 */
import { and, asc, eq, gt, or } from "drizzle-orm"
import { after } from "next/server"

import { titleOf } from "../cars/title"
import { safeErrorMessage } from "../core/safe-error"
import { unscopedDb } from "../db/client"
import { cars, dealers, leads } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { getVariantById } from "../variants/repo"
import { type Deps, PUSH_WINDOW_MS, announceOnce, notAnnounced } from "./announce"
import { pushTableMissing } from "./devices"
import { newLeadPush } from "./message"
import { vapidKeys } from "./web-push"

const PER_RUN = 20
const BUDGET_MS = 4_000
const NOT_READY = "push needs migration 0063"

type Lead = Pick<typeof leads.$inferSelect, "id" | "dealerId" | "carId" | "source" | "status" | "preferredAt">
/** A lead still waiting for the dealer, or a car somebody just paid to hold. */
const worthTelling = (l: Lead) => l.status === "new" || l.source === "hold"

async function announce(lead: Lead, now: Date, deps: Deps): Promise<string> {
  if (!worthTelling(lead)) return "nothing to send"
  const db = scopedDb(lead.dealerId)
  if ((await db.pushDevices.count()) === 0) return "no devices"
  const [shop] = await unscopedDb.select({ name: dealers.displayName }).from(dealers).where(eq(dealers.id, lead.dealerId)).limit(1)
  const [car] = await db.cars.select(eq(cars.id, lead.carId), { limit: 1 })
  if (!shop || !car) return "nothing to send"
  const title = titleOf(car.year, car.variantId ? ((await getVariantById(car.variantId)) ?? null) : null)
  return announceOnce(lead.dealerId, "lead", lead.id, newLeadPush({ id: lead.dealerId, name: shop.name }, { ...lead, car: title }), now, deps)
}

/** One lead, now. */
export async function pushNewLead(dealerId: string, leadId: string, now = new Date(), deps: Deps = {}): Promise<string> {
  if (!vapidKeys()) return "push is not set up"
  try {
    const [lead] = await scopedDb(dealerId).leads.select(eq(leads.id, leadId), { limit: 1 })
    return lead ? await announce(lead, now, deps) : "nothing to send"
  } catch (error) {
    if (pushTableMissing(error)) return NOT_READY
    throw error
  }
}

/** Called once a lead is saved. It runs after the buyer has their answer, and never throws. */
export function pushNewLeadSoon(dealerId: string, leadId: string): void {
  if (!vapidKeys()) return
  const run = () => pushNewLead(dealerId, leadId).then(() => {}, (error) => console.error(`new lead alert not sent: ${safeErrorMessage(error)}`))
  try {
    after(run)
  } catch {
    void run() // outside a request
  }
}

/** The newest leads whose showroom asked for alerts and was not told yet. */
export async function pushWaitingLeads(now = new Date(), deps: Deps = {}): Promise<string> {
  if (!vapidKeys()) return "push is not set up"
  const started = Date.now()
  try {
    const waiting = await unscopedDb
      .select({ id: leads.id, dealerId: leads.dealerId, carId: leads.carId, source: leads.source, status: leads.status, preferredAt: leads.preferredAt })
      .from(leads)
      .where(and(gt(leads.createdAt, new Date(now.getTime() - PUSH_WINDOW_MS)), or(eq(leads.status, "new"), eq(leads.source, "hold")), notAnnounced("lead", leads)))
      .orderBy(asc(leads.createdAt))
      .limit(PER_RUN)
    let done = 0
    for (const lead of waiting) {
      if (Date.now() - started > BUDGET_MS) break
      try {
        await announce(lead, now, deps)
        done++
      } catch (error) {
        console.error(`new lead alert failed for one showroom: ${safeErrorMessage(error)}`)
      }
    }
    return done ? `${done} late lead alerts` : "no lead alerts"
  } catch (error) {
    if (pushTableMissing(error)) return NOT_READY
    throw error
  }
}

import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"

import { unscopedDb } from "../db/client"
import { dealerUsers, dealers, menuCategories } from "../db/schema"
import { recordSecurityEvent } from "../core/security-audit"
import { type OnboardInput, toDealerValues } from "../dealers/onboard"
import { getBusinessType } from "../verticals/business-types"
import type { GstRecord } from "../gst/gstin"
import { sealGst } from "../gst/store"

export async function isSlugTaken(slug: string): Promise<boolean> {
  const [row] = await unscopedDb.select({ id: dealers.id }).from(dealers).where(eq(dealers.slug, slug)).limit(1)
  return Boolean(row)
}

/** Creates a dealership and makes `userId` its owner. Throws with Postgres code 23505 if the slug is taken. */
export async function createDealerForOwner(userId: string, input: OnboardInput, logoUrl?: string, gst?: GstRecord | null): Promise<string> {
  return unscopedDb.transaction(async (tx) => {
    // The id is chosen here so the GST record can be sealed under this business's own key in the same insert.
    const id = randomUUID()
    const [dealer] = await tx
      .insert(dealers)
      .values({ ...toDealerValues(input, logoUrl), id, ...(gst ? { profile: { gst: sealGst(gst, id) } } : {}) })
      .returning({ id: dealers.id })
    await tx.insert(dealerUsers).values({ dealerId: dealer.id, userId, role: "owner" })
    // A new shop or professional starts with the usual categories for its kind of business, so the catalogue is never an empty page.
    const type = getBusinessType(input.industry, input.businessType)
    if (type)
      await tx.insert(menuCategories).values(type.starterCategories.map((name, sortOrder) => ({ dealerId: dealer.id, name, sortOrder })))
    // Business ownership starts here; it is recorded atomically with the grant, so an ownership grant without a trail cannot exist.
    await recordSecurityEvent({ actorType: "user", actorId: userId, businessId: dealer.id, action: "business.created", targetType: "business", targetId: dealer.id, outcome: "success", metadata: { industry: input.industry } }, tx)
    if (gst) await recordSecurityEvent({ actorType: "user", actorId: userId, businessId: dealer.id, action: "business.gst.saved", targetType: "business", targetId: dealer.id, outcome: "success", metadata: { source: "signup" } }, tx)
    return dealer.id
  })
}

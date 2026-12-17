import { eq } from "drizzle-orm"

import type { BusinessHours } from "../hours"
import { unscopedDb } from "../db/client"
import { dealers } from "../db/schema"
import type { DealerTheme } from "../theme/tokens"

// `dealers` is the tenant root, so it is written by id here rather than through scopedDb. Callers pass the dealer id
// from the signed-in session, never from the request.

export async function setDealerHours(dealerId: string, hours: BusinessHours): Promise<void> {
  await unscopedDb.update(dealers).set({ businessHours: hours }).where(eq(dealers.id, dealerId))
}

export async function setDealerTheme(dealerId: string, theme: DealerTheme): Promise<void> {
  await unscopedDb.update(dealers).set({ theme }).where(eq(dealers.id, dealerId))
}

export async function setDealerDetails(dealerId: string, details: Partial<Pick<typeof dealers.$inferInsert, "displayName" | "city" | "phone" | "businessType" | "logoUrl">>): Promise<void> {
  await unscopedDb.update(dealers).set(details).where(eq(dealers.id, dealerId))
}

/** The saved place and range of one business, for code that only has its id. */
export async function dealerServiceArea(dealerId: string): Promise<unknown> {
  return (await unscopedDb.select({ area: dealers.serviceArea }).from(dealers).where(eq(dealers.id, dealerId)).limit(1))[0]?.area ?? null
}

export async function setPublicLocation(dealerId: string, location: typeof dealers.$inferSelect.publicLocation) {
  await unscopedDb.update(dealers).set({publicLocation:location}).where(eq(dealers.id,dealerId))
}

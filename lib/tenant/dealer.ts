import { publicPlace } from "../seo/location"
import { eq } from "drizzle-orm"
import { cache } from "react"

import { unscopedDb } from "../db/client"
import { dealers } from "../db/schema"
import { billingState, effectivePlanKey } from "../billing/state"
import { getPlan } from "../plans"
import { DEFAULT_THEME, dealerThemeSchema, type DealerTheme } from "../theme/tokens"

export type DealerProfile = Omit<typeof dealers.$inferSelect, "theme"> & {
  theme: DealerTheme
  hasDeliveryRadius?: boolean
  whiteLabel: boolean
  /** Trial over and no payment: the public showroom is offline. */
  suspended: boolean
}

function toProfile(row: typeof dealers.$inferSelect): DealerProfile {
  const parsed = dealerThemeSchema.safeParse(row.theme)
  return { ...row, hasDeliveryRadius: typeof row.serviceArea?.radiusKm === "number", theme: parsed.success ? parsed.data : DEFAULT_THEME, whiteLabel: getPlan(effectivePlanKey(row)).whiteLabel, suspended: !billingState(row).hasAccess }
}

/** The dealers table is the tenant root, so it is looked up by slug, not scoped by dealer_id. */
export const getDealerBySlug = cache(async (slug: string): Promise<DealerProfile | null> => {
  const [row] = await unscopedDb.select().from(dealers).where(eq(dealers.slug, slug)).limit(1)
  return row ? toProfile(row) : null
})

export { resolveCustomDomain, resolveShortCode } from "./lookup"

/** Public presentation never inherits operational address fields after SEO enrollment, even on rollback. */
export const getPublicDealer = cache(async (slug: string) => {
  const dealer = await getDealerBySlug(slug)
  return dealer && publicFields(dealer)
})

/** The same public presentation for a row read another way. */
export const toPublicDealer = (row: typeof dealers.$inferSelect): DealerProfile => publicFields(toProfile(row))

function publicFields(dealer: DealerProfile): DealerProfile {
  if (!dealer.seoEnrolled) return dealer
  const location = publicPlace(dealer.publicLocation)
  return {
    ...dealer, publicLocation: location, city: [location?.locality, location?.city].filter(Boolean).join(", "), serviceArea: null,
    profile: { ...dealer.profile, address: "", mapsUrl: "" },
  }
}

/** One business's own row, for a caller that has already checked the signed-in user may act for it. */
export async function getDealerById(id: string): Promise<typeof dealers.$inferSelect | null> {
  const [row] = await unscopedDb.select().from(dealers).where(eq(dealers.id, id)).limit(1)
  return row ?? null
}

import { notFound } from "next/navigation"

import { getPublicDealer } from "../tenant/dealer"
import { loadStorefront } from "./storefront-data"
import { isOrderIndustry } from "../verticals"

/** Dealer and storefront for a public restaurant page, or a 404 for any other kind of business. */
export async function restaurantPage(params: Promise<{ dealer: string }>) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer || dealer.suspended || !isOrderIndustry(dealer.industry)) notFound()
  return { dealer, store: await loadStorefront(dealer) }
}

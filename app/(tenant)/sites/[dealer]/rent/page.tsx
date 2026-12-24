import { notFound } from "next/navigation"

import { StoreHome } from "@/components/restaurant/store/home"
import { rentsOut } from "@/lib/restaurant/rental"
import { loadStorefront } from "@/lib/restaurant/storefront-data"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { isOrderIndustry } from "@/lib/verticals"

export const metadata = { title: "Rent" }

/** The Rent home of a shop that rents clothes and jewellery out: the same home as /, with only the pieces for rent. */
export default async function RentHome({ params }: { params: Promise<{ dealer: string }> }) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer || !isOrderIndustry(dealer.industry)) notFound()
  const store = await loadStorefront(dealer)
  if (!rentsOut(store.dishes)) notFound()
  return <StoreHome dealer={dealer} store={store} shop="rent" />
}

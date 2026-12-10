import { FavouritesGrid } from "@/components/restaurant/store/favourites-grid"
import { StorePage } from "@/components/restaurant/store/ui"
import { restaurantPage } from "@/lib/restaurant/page-data"
import { ShortlistPage } from "@/components/motos/store/shortlist-page"
import { loadShowroomListing } from "@/lib/cars/storefront"
import { getPublicDealer } from "@/lib/tenant/dealer"

export const metadata = { title: "Favourites" }

export default async function FavouritesPage({ params }: { params: Promise<{ dealer: string }> }) {
  // A showroom's saved cars: its shortlist (kept on the buyer's device).
  const showroom = await getPublicDealer((await params).dealer)
  if (showroom?.industry === "motors" && !showroom.suspended) return <ShortlistPage listing={await loadShowroomListing(showroom.id)} />
  const { store } = await restaurantPage(params)
  return (
    <StorePage>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Favourites</h1>
      <FavouritesGrid dishes={store.dishes} canOrder={store.canOrder} />
    </StorePage>
  )
}

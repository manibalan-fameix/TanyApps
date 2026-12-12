import { siteUrl } from "@/lib/tenant/domains"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { PilotCatalogue } from "@/components/restaurant/store/pilot-catalogue"
import { pilotEnabled } from "@/lib/seo/policy"
import { CategoryGrid } from "@/components/restaurant/store/category-grid"
import { MenuCatalogue } from "@/components/restaurant/store/menu-catalogue"
import { STORE_CONTENT } from "@/components/restaurant/store/layout"
import { restaurantPage } from "@/lib/restaurant/page-data"
import { cn } from "@/lib/utils"

export async function generateMetadata({params,searchParams}: {params:Promise<{dealer:string}>;searchParams:Promise<{after?:string}>}) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer || !pilotEnabled(dealer)) return {title:"Menu"}
  const after = (await searchParams).after
  return {title:"Products", alternates:{canonical:await siteUrl(dealer.slug, "/menu" + (after ? "?after="+encodeURIComponent(after) : ""))}}
}

// Fills the screen below the fixed header and above the phone tab bar; only the dish list scrolls.
export default async function MenuPage({
  params,
}: {
  params: Promise<{ dealer: string }>
}) {
  const { dealer, store } = await restaurantPage(params)
  if (pilotEnabled(dealer)) return <PilotCatalogue store={store} title="Products" path="/menu" />
  return (
    <>
      <CategoryGrid
        dishes={store.dishes}
        categories={store.categories}
        banners={store.banners}
      />
      <main
        className={cn(
          STORE_CONTENT,
          "hidden h-[calc(100dvh-9rem)] min-h-0 flex-col overflow-hidden pb-4 md:flex md:h-[calc(100dvh-6rem)] md:pb-6"
        )}
      >
        <h1 className="sr-only">Menu</h1>
        <MenuCatalogue
          dishes={store.dishes}
          categories={store.categories}
          canOrder={store.canOrder}
        />
      </main>
    </>
  )
}

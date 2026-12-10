import type { CSSProperties } from "react"
import { notFound } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import { Grid02Icon, Shield01Icon } from "@hugeicons/core-free-icons"

import { CarGridCard } from "@/components/cars/car-grid-card"
import { ChatWidget } from "@/components/chat/chat-widget"
import { FiltersButton } from "@/components/motos/store/filters-button"
import { CarFiltersSidebar } from "@/components/tenant/car-filters-sidebar"
import { ViewBeacon } from "@/components/tenant/view-beacon"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { isChatEnabled } from "@/lib/ai/chat"
import { facetOptions, filterListing, parseCarFilters, type CarFilters } from "@/lib/cars/filters"
import { loadShowroomListing } from "@/lib/cars/storefront"
import { copy } from "@/lib/copy"
import { getPublicDealer } from "@/lib/tenant/dealer"

const t = copy.tenant

export const metadata = { title: "All cars" }

/** How many filters are on, for the phone's Filters button. The search box is shown separately. */
function activeFilters(f: CarFilters): number {
  const lists = [f.models, f.fuels, f.transmissions, f.bodyTypes, f.colours, f.rtos, f.owners, f.seats, f.features, f.safetyFeatures, f.discounts]
  const ranges = [f.minPrice ?? f.maxPrice, f.minKm ?? f.maxKm, f.minYear ?? f.maxYear]
  return lists.filter((l) => l.length > 0).length + ranges.filter((v) => v != null).length + Number(f.warranty) + Number(f.returnAssurance)
}

/** Every car in the showroom with the filter sidebar: what the showroom home used to be, now under the retail-style header and strip. */
export default async function AllCarsPage({
  params,
  searchParams,
}: {
  params: Promise<{ dealer: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer || dealer.industry !== "motors") notFound()

  const listing = await loadShowroomListing(dealer.id)
  const filters = parseCarFilters(await searchParams)
  const facets = facetOptions(listing)
  const results = filterListing(listing, filters)

  return (
    <>
      <SidebarProvider className="min-h-0" style={{ "--sidebar-width": "19rem" } as CSSProperties}>
        <CarFiltersSidebar filters={filters} facets={facets} resultCount={results.length} />
        <SidebarInset className="min-w-0 bg-background">
          <main className="w-full px-4 pt-6 pb-4 sm:px-6 lg:px-10 lg:pt-8">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight">{filters.q ? "Matching cars" : "All cars"}</h1>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{results.length}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {filters.q ? `Results for “${filters.q}”.` : "Cars selected for quality, value, and the road ahead."}
                </p>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <FiltersButton active={activeFilters(filters)} />
                <div className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm text-muted-foreground sm:flex">
                  <HugeiconsIcon icon={Shield01Icon} strokeWidth={2} className="size-4 text-primary" />
                  Verified inventory
                </div>
              </div>
            </div>
            {results.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
                <HugeiconsIcon icon={Grid02Icon} strokeWidth={1.5} className="mx-auto size-9 text-muted-foreground" />
                <p className="mt-4 font-medium">{filters.q ? t.noSearchResults : t.noCars}</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{t.emptyHint}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3 2xl:grid-cols-4">
                {results.map((item) => (
                  <CarGridCard key={item.id} item={item} />
                ))}
              </div>
            )}
          </main>
        </SidebarInset>
      </SidebarProvider>
      {isChatEnabled() ? (
        <ChatWidget
          scope={{ type: "general" }}
          greeting={t.chat.generalGreeting(dealer.displayName)}
          questions={t.chat.generalQuestions}
          handoff={dealer.phone ? { phone: dealer.phone, message: t.chat.whatsappGeneral(dealer.displayName) } : null}
        />
      ) : null}
      <ViewBeacon />
    </>
  )
}

import Link from "next/link"
import { Call02Icon, Clock01Icon, Location01Icon, Mail01Icon, Navigation03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ShortlistProvider } from "@/components/motos/store/shortlist"
import { ShowroomBottomNav, ShowroomBottomSpacer, ShowroomHeader, type ShowroomHeaderData } from "@/components/motos/store/header"
import { PoweredBy } from "@/components/tenant/powered-by"
import type { ListingItem } from "@/lib/cars/filters"
import { summariseHours } from "@/lib/hours"
import { mapsUrl } from "@/lib/restaurant/location"
import { readProfile } from "@/lib/restaurant/profile"
import { readServiceArea } from "@/lib/restaurant/service-area"
import type { DealerProfile } from "@/lib/tenant/dealer"

/** Where the showroom is on a map: its pin when it has one, otherwise a map search for its name and town. */
export function showroomDirections(dealer: DealerProfile): string {
  const area = readServiceArea(dealer.serviceArea)
  if (area) return mapsUrl(area.lat, area.lng)
  const place = [dealer.displayName, readProfile(dealer.profile).address || dealer.city].filter(Boolean).join(", ")
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
}

/** Makes and models in stock, most common first, for the rotating search hint. */
function searchHints(listing: ListingItem[]): string[] {
  const counts = new Map<string, number>()
  for (const item of listing) if (item.model) counts.set(item.model, (counts.get(item.model) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([model]) => model).slice(0, 10)
}

/**
 * Header, brand strip, footer and phone bottom bar around every public motors page: the retail storefront's frame with showroom
 * content (All cars and Showroom tabs, shortlist instead of cart, call and directions in the strip).
 * --showroom-top is the height of the fixed header plus the visible strip, for pages that pin things under it.
 */
export function ShowroomShell({ dealer, listing, children }: { dealer: DealerProfile; listing: ListingItem[]; children: React.ReactNode }) {
  const data: ShowroomHeaderData = {
    name: dealer.displayName,
    logoUrl: dealer.logoUrl,
    city: dealer.city?.trim() || null,
    phone: dealer.phone,
    hours: dealer.businessHours ?? null,
    directionsUrl: showroomDirections(dealer),
    searchHints: searchHints(listing),
  }
  return (
    <ShortlistProvider slug={dealer.slug}>
      <div className="[--showroom-top:6.5rem] md:[--showroom-top:7.5rem]">
        <ShowroomHeader data={data} />
        {children}
        <ShowroomFooter dealer={dealer} listing={listing} />
        <ShowroomBottomSpacer />
        <ShowroomBottomNav phone={dealer.phone} />
      </div>
    </ShortlistProvider>
  )
}

function ShowroomFooter({ dealer, listing }: { dealer: DealerProfile; listing: ListingItem[] }) {
  const profile = readProfile(dealer.profile)
  const hours = summariseHours(dealer.businessHours)
  const bodyTypes = [...new Set(listing.map((i) => i.bodyType).filter((v): v is string => Boolean(v)))].sort()
  return (
    <footer className="relative z-20 mt-12 border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 md:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{dealer.displayName}</h2>
          {profile.tagline ? <p className="mt-1 text-sm font-medium text-primary">{profile.tagline}</p> : null}
          <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
            {dealer.city ? `Quality used cars in ${dealer.city}.` : "Quality used cars."} Shortlist the ones you like and visit or call the showroom.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-medium">Cars</h3>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
            <li><Link href="/cars" className="hover:text-foreground">All cars ({listing.length})</Link></li>
            {bodyTypes.map((type) => (
              <li key={type}><Link href={`/cars?bodyType=${encodeURIComponent(type)}`} className="hover:text-foreground">{type}</Link></li>
            ))}
            <li><Link href="/favourites" className="hover:text-foreground">Your shortlist</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-medium">Showroom</h3>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
            {dealer.phone ? (
              <li><a href={`tel:${dealer.phone}`} className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Call02Icon} strokeWidth={2} className="size-4" />{dealer.phone.replace(/^\+91/, "+91 ")}</a></li>
            ) : null}
            {profile.email ? (
              <li><a href={`mailto:${profile.email}`} className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Mail01Icon} strokeWidth={2} className="size-4" />{profile.email}</a></li>
            ) : null}
            {profile.address || dealer.city ? (
              <li><Link href="/info" className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="size-4" />{profile.address || dealer.city}</Link></li>
            ) : null}
            {hours ? <li className="inline-flex items-center gap-2"><HugeiconsIcon icon={Clock01Icon} strokeWidth={2} className="size-4" />{hours}</li> : null}
            <li><a href={showroomDirections(dealer)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Navigation03Icon} strokeWidth={2} className="size-4" />Get directions</a></li>
          </ul>
        </div>
      </div>
      {dealer.whiteLabel ? null : <div className="pb-6"><PoweredBy product={dealer.industry} /></div>}
    </footer>
  )
}

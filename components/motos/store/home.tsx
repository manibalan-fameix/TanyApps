import Link from "next/link"
import { ArrowRight01Icon, Car01Icon, GridViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { CarTile } from "@/components/motos/store/car-tile"
import { ScrollRow } from "@/components/restaurant/store/scroll-row"
import type { ListingItem } from "@/lib/cars/filters"
import { bodyTypeOptions } from "@/lib/cars/marketplace"
import { copy } from "@/lib/copy"

const OFFERS = [
  { src: "/offer-quality-checked-cars.png", alt: "Quality-checked cars" },
  { src: "/offer-easy-finance.png", alt: "Easy finance assistance" },
  { src: "/offer-transparent-documentation.png", alt: "Transparent documentation" },
]

/** A car tile's share of a row: most of the phone screen, then three, four across. The row's gap is 1rem. */
const CAR_SLOT = "w-[72%] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)]"
const ROW_SIZE = 12
const AUTOMATIC = ["Automatic", "CVT", "AMT", "DCT"]

type Shortcut = { label: string; href: string; count: number }

/** Body types in stock first (in the usual order), then handy price and gearbox shortcuts; each one opens the All cars page filtered. */
function shortcuts(listing: ListingItem[]): Shortcut[] {
  const byBody = (type: string) => listing.filter((i) => i.bodyType === type).length
  const body = bodyTypeOptions.map((type) => ({ label: type, href: `/cars?bodyType=${encodeURIComponent(type)}`, count: byBody(type) })).filter((s) => s.count > 0)
  const under5 = listing.filter((i) => i.askingPrice != null && i.askingPrice <= 500_000).length
  const automatic = listing.filter((i) => i.transmission && AUTOMATIC.includes(i.transmission)).length
  const diesel = listing.filter((i) => i.fuel === "Diesel").length
  return [
    ...body,
    { label: "Under ₹5 lakh", href: "/cars?maxPrice=500000", count: under5 },
    { label: "Automatic", href: `/cars?${AUTOMATIC.map((t) => `transmission=${t}`).join("&")}`, count: automatic },
    { label: "Diesel", href: "/cars?fuel=Diesel", count: diesel },
  ].filter((s) => s.count > 0)
}

function CarRow({ title, subtitle, href, cars }: { title: string; subtitle?: string; href: string; cars: ListingItem[] }) {
  if (cars.length === 0) return null
  return (
    <section className="mt-10">
      <div className="flex items-end justify-between gap-4 px-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight md:text-2xl">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline">
          See all
          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4" />
        </Link>
      </div>
      <ScrollRow className="mt-4">
        {cars.slice(0, ROW_SIZE).map((item) => (
          <CarTile key={item.id} item={item} className={CAR_SLOT} />
        ))}
      </ScrollRow>
    </section>
  )
}

/**
 * The showroom's home page in the retail layout: offer banners, round shortcuts (body types, price, gearbox) and rows of cars,
 * each with "See all" into the filtered All cars page.
 */
export function ShowroomHome({ listing }: { listing: ListingItem[] }) {
  const circles = shortcuts(listing)
  const under5 = listing.filter((i) => i.askingPrice != null && i.askingPrice <= 500_000)
  const automatic = listing.filter((i) => i.transmission && AUTOMATIC.includes(i.transmission))
  const lowKm = listing.filter((i) => i.kmDriven != null && i.kmDriven <= 40_000).sort((a, b) => (a.kmDriven ?? 0) - (b.kmDriven ?? 0))

  return (
    <main className="mx-auto max-w-7xl pt-2 pb-4">
      <h1 className="sr-only">Cars for sale</h1>
      <ScrollRow className="mt-4" dots={OFFERS.length}>
        {OFFERS.map((offer) => (
          <li key={offer.src} className="w-[85%] shrink-0 snap-start sm:w-[26rem]">
            <div className="aspect-[3/1] overflow-hidden rounded-2xl border border-border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={offer.src} alt={offer.alt} className="size-full object-cover" />
            </div>
          </li>
        ))}
      </ScrollRow>

      {circles.length > 0 ? (
        <ScrollRow className="mt-6" listClassName="gap-3">
          {[{ label: "All cars", href: "/cars", count: listing.length }, ...circles].map((c, i) => (
            <li key={c.href} className="shrink-0 snap-start">
              <Link href={c.href} className="flex w-24 flex-col items-center gap-2 text-center">
                <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <HugeiconsIcon icon={i === 0 ? GridViewIcon : Car01Icon} strokeWidth={1.75} className="size-9" />
                </span>
                <span className="w-full truncate text-sm font-medium">{c.label}</span>
                <span className="-mt-1.5 text-xs text-muted-foreground">{c.count} {c.count === 1 ? "car" : "cars"}</span>
              </Link>
            </li>
          ))}
        </ScrollRow>
      ) : null}

      {listing.length === 0 ? (
        <div className="mx-4 mt-10 rounded-3xl border border-dashed border-border bg-card p-10 text-center">
          <HugeiconsIcon icon={Car01Icon} strokeWidth={1.5} className="mx-auto size-9 text-muted-foreground" />
          <p className="mt-4 font-medium">{copy.tenant.noCars}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{copy.tenant.emptyHint}</p>
        </div>
      ) : (
        <>
          <CarRow title="Just arrived" subtitle="The newest cars in the showroom" href="/cars" cars={listing} />
          <CarRow title="Under ₹5 lakh" subtitle="Great value, checked and ready" href="/cars?maxPrice=500000" cars={under5} />
          <CarRow title="Automatic cars" subtitle="Easy driving in city traffic" href={`/cars?${AUTOMATIC.map((t) => `transmission=${t}`).join("&")}`} cars={automatic} />
          <CarRow title="Low kilometres" subtitle="Driven under 40,000 km" href="/cars?maxKm=40000" cars={lowKm} />
        </>
      )}
    </main>
  )
}

"use client"

import Link from "next/link"
import { FavouriteIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { CarGridCard } from "@/components/cars/car-grid-card"
import { useShortlist } from "@/components/motos/store/shortlist"
import { buttonVariants } from "@/components/ui/button"
import type { ListingItem } from "@/lib/cars/filters"

/** The cars this buyer has hearted, newest heart first. A car that has since been sold drops out of the list on its own. */
export function ShortlistPage({ listing }: { listing: ListingItem[] }) {
  const shortlist = useShortlist()
  const byId = new Map(listing.map((item) => [item.id, item]))
  const cars = shortlist.ids.map((id) => byId.get(id)).filter((item): item is ListingItem => Boolean(item))

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-4 sm:px-6 lg:px-8 lg:pt-8">
      <h1 className="text-2xl font-bold tracking-tight">Your shortlist</h1>
      <p className="mt-1 text-sm text-muted-foreground">Cars you hearted in this showroom. Saved on this device.</p>
      {!shortlist.ready ? null : cars.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-dashed border-border bg-card p-10 text-center">
          <HugeiconsIcon icon={FavouriteIcon} strokeWidth={1.5} className="mx-auto size-9 text-muted-foreground" />
          <p className="mt-4 font-medium">No cars shortlisted yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Tap the heart on any car to keep it here and compare later.</p>
          <Link href="/cars" className={buttonVariants({ className: "mt-5 rounded-full" })}>
            Browse all cars
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3">
          {cars.map((item) => (
            <CarGridCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </main>
  )
}

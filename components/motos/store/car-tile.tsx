"use client"

import Link from "next/link"
import { Car01Icon, FavouriteIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useShortlist } from "@/components/motos/store/shortlist"
import type { ListingItem } from "@/lib/cars/filters"
import { formatInr } from "@/lib/share/caption"
import { cn } from "@/lib/utils"

const km = (n: number) => `${new Intl.NumberFormat("en-IN").format(n)} km`

/** One car in a home-page row, built like the retail product tile: photo with the shortlist heart, price chip, name and the key facts. */
export function CarTile({ item, className }: { item: ListingItem; className?: string }) {
  const shortlist = useShortlist()
  const saved = shortlist.has(item.id)
  const facts = [item.kmDriven != null ? km(item.kmDriven) : null, item.fuel, item.transmission].filter(Boolean).join(" · ")
  return (
    <li className={className}>
      <div className="relative">
        <Link href={`/${item.slug}`} className="block overflow-hidden rounded-2xl border border-border bg-muted">
          {item.images[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.images[0]} alt={item.title} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-300 hover:scale-[1.03]" />
          ) : (
            <span className="flex aspect-[4/3] w-full items-center justify-center text-muted-foreground">
              <HugeiconsIcon icon={Car01Icon} strokeWidth={1.5} className="size-10" />
            </span>
          )}
        </Link>
        <button
          type="button"
          aria-label={saved ? `Remove ${item.title} from your shortlist` : `Shortlist ${item.title}`}
          aria-pressed={saved}
          onClick={() => shortlist.toggle(item.id)}
          className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full bg-background/90 shadow-sm backdrop-blur-sm transition-colors hover:bg-background"
        >
          <HugeiconsIcon icon={FavouriteIcon} strokeWidth={2} className={cn("size-4.5", saved && "fill-primary text-primary")} />
        </button>
        {item.regPrefix ? <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-semibold backdrop-blur-sm">{item.regPrefix}</span> : null}
      </div>
      <Link href={`/${item.slug}`} className="mt-2 block">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {item.askingPrice != null ? <span className="rounded-md bg-primary px-1.5 py-0.5 text-sm font-bold text-primary-foreground">₹{formatInr(item.askingPrice)}</span> : null}
          {item.emiPerMonth ? <span className="text-xs text-muted-foreground">EMI ₹{formatInr(item.emiPerMonth)}/m</span> : null}
        </span>
        <span className="mt-1.5 line-clamp-1 font-semibold">{item.title}</span>
        {item.variantLabel || facts ? <span className="line-clamp-1 text-sm text-muted-foreground">{[item.variantLabel, facts].filter(Boolean).join(" · ")}</span> : null}
      </Link>
    </li>
  )
}

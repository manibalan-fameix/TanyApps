"use client"

import Link from "next/link"
import { Add01Icon, Album02Icon, Calendar03Icon, Clock01Icon, Globe02Icon, MinusSignIcon, Package01Icon, StarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import { useCart } from "@/components/restaurant/cart-provider"
import { DishTrigger } from "@/components/restaurant/store/dish-popup"
import { PhotoCarousel } from "@/components/restaurant/store/photo-carousel"
import { useItemIcon, useStoreTerms } from "@/components/restaurant/store/terms-context"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { durationLabel } from "@/lib/experts/settings"
import { formatRupees } from "@/lib/restaurant/menu"
import { type StoreDish, dishPhotos, offerPercent, struckPrice } from "@/lib/restaurant/storefront"
import { cn } from "@/lib/utils"
import { readRental } from "@/lib/restaurant/rental"

/** One card per line on a phone, side by side where there is room. Professionals and clothing shops use these cards (StoreTerms.cards). */
export const SERVICE_GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"

// Small to look at, but the area that takes a tap reaches a little past the edge.
const PILL = "relative h-8 min-w-17 shrink-0 rounded-full px-4 text-[13px] font-medium tracking-normal after:absolute after:-inset-1.5 after:content-['']"

/** The red (shop colour) pill: books the service (adds the item, in a shop), opens it when there are options to choose from, and counts once it is in the cart. */
function BookButton({ dish, price }: { dish: StoreDish; price: number }) {
  const t = useT()
  const cart = useCart()
  const { visits } = useStoreTerms()
  const label = visits ? t("Book") : t("Add")
  const named = visits ? t("Book {name}", { name: dish.name }) : t("Add {name}", { name: dish.name })
  const portion = dish.portions[0]?.label ?? null
  const qty = cart.lines.find((l) => l.itemId === dish.id && l.portion === portion)?.qty ?? 0

  // A rented piece needs a pickup date first, chosen on its page.
  if (readRental(dish.details.rental)) {
    return (
      <DishTrigger id={dish.id} aria-label={t("Rent {name}", { name: dish.name })} className={cn(buttonVariants(), PILL)}>
        {t("Rent")}
      </DishTrigger>
    )
  }
  if (dish.portions.length > 1) {
    return (
      <DishTrigger id={dish.id} aria-label={named} className={cn(buttonVariants(), PILL)}>
        {label}
      </DishTrigger>
    )
  }
  if (qty > 0) {
    return (
      <div className="flex h-8 shrink-0 items-center rounded-full bg-primary text-[13px] font-medium text-primary-foreground">
        <Button size="icon" className="relative size-8 rounded-full after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']" aria-label={t("Decrease {name}", { name: dish.name })} onClick={() => cart.setQty(dish.id, portion, qty - 1)}>
          <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2.5} className="size-3.5" />
        </Button>
        <span className="min-w-4 text-center" aria-live="polite">{qty}</span>
        <Button size="icon" className="relative size-8 rounded-full after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']" aria-label={t("Increase {name}", { name: dish.name })} onClick={() => cart.setQty(dish.id, portion, qty + 1)}>
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2.5} className="size-3.5" />
        </Button>
      </div>
    )
  }
  return (
    <Button className={PILL} aria-label={named} onClick={() => cart.add({ itemId: dish.id, name: dish.name, portion, price })}>
      {label}
    </Button>
  )
}

/** 3,300,000 as "3.3M": a count has to stay short on a card. */
const compactCount = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n)

/**
 * The quiet line under the name: "4.9 (128) · 2 HR". The rating is what customers really gave, so a service nobody has reviewed
 * yet shows its time and that we come to them instead.
 */
function ServiceFacts({ dish }: { dish: StoreDish }) {
  const t = useT()
  const { online, visits } = useStoreTerms()
  const minutes = dish.details.durationMinutes
  const rating = dish.rating
  const time = minutes ? durationLabel(minutes) : null
  if (!dish.isAvailable) return <p className={FACTS}>{t(visits ? msg("Not available right now") : msg("Sold out"))}</p>
  const rental = readRental(dish.details.rental)
  if (rental) {
    return (
      <p className={FACTS}>
        <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} aria-hidden className="size-3.5 shrink-0" />
        <span className="shrink-0">{t.n(rental.days, "{n} day", "{n} days")}</span>
        {rental.deposit > 0 ? (
          <>
            <span aria-hidden>·</span>
            <span className="truncate">{t("{amount} deposit", { amount: formatRupees(rental.deposit) })}</span>
          </>
        ) : null}
      </p>
    )
  }
  // A shop's item: its rating once it has one, then that it is in stock.
  if (!visits) {
    return (
      <p className={FACTS}>
        <HugeiconsIcon icon={rating ? StarIcon : Package01Icon} strokeWidth={2} aria-hidden className={cn("size-3.5 shrink-0", rating && "fill-current")} />
        {rating ? (
          <span className="shrink-0">
            <span className="sr-only">{t("Rated {value} out of 5", { value: rating.value.toFixed(1) })} </span>
            <span aria-hidden>{rating.value.toFixed(1)} </span>({compactCount(rating.count)})
          </span>
        ) : null}
        {rating ? <span aria-hidden>·</span> : null}
        <span className="truncate">{t("In stock")}</span>
      </p>
    )
  }
  return (
    <p className={FACTS}>
      <HugeiconsIcon icon={rating ? StarIcon : online ? Globe02Icon : Clock01Icon} strokeWidth={2} aria-hidden className={cn("size-3.5 shrink-0", rating && "fill-current")} />
      {rating ? (
        <span className="shrink-0">
          <span className="sr-only">{t("Rated {value} out of 5", { value: rating.value.toFixed(1) })} </span>
          <span aria-hidden>{rating.value.toFixed(1)} </span>({compactCount(rating.count)})
        </span>
      ) : null}
      {rating && time ? <span aria-hidden>·</span> : null}
      {time ? <span className="shrink-0 uppercase">{time}</span> : null}
      {rating ? null : (
        <>
          {time ? <span aria-hidden>·</span> : null}
          <span className="truncate">{t(online ? msg("Done online") : msg("At your place"))}</span>
        </>
      )}
    </p>
  )
}

const FACTS = "mt-1 flex min-w-0 items-center gap-1 text-[13px] leading-[1.4] font-medium text-muted-foreground"

/** The bottom of every card: price over time and options on the left, Book on the right. */
function PriceAndBook({ dish, canOrder, className }: { dish: StoreDish; canOrder: boolean; className?: string }) {
  const t = useT()
  const { visits } = useStoreTerms()
  const struck = struckPrice(dish)
  const options = dish.portions.length
  const from = options ? Math.min(...dish.portions.map((p) => p.price)) : dish.price
  return (
    <div className={cn("mt-auto flex items-center justify-between gap-3", className)}>
      <div className="min-w-0 text-[13px] leading-[1.35] tracking-[-0.01em] text-muted-foreground">
        <p>
          {dish.portions.length > 1 && dish.portions.some((p) => p.price !== from) ? <>{t("Starts at")} </> : null}
          <span className={cn("font-semibold text-foreground", visits ? "text-[15px]" : "text-lg")}>{formatRupees(from)}</span>
          {struck !== null ? <span className="ml-1.5 line-through">{formatRupees(struck)}</span> : null}
        </p>
        {/* A shop lists its sizes (S · M · L); a service counts its options. */}
        {options > 1 ? <p className={cn("truncate", !visits && "mt-1")}>{visits ? t.n(options, "{n} option", "{n} options") : dish.portions.map((p) => p.label).join(" · ")}</p> : null}
      </div>
      {canOrder && dish.isAvailable ? <BookButton dish={dish} price={from} /> : null}
    </div>
  )
}

function Photo({ src, iconClassName }: { src: string | undefined; iconClassName: string }) {
  const itemIcon = useItemIcon()
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
  ) : (
    <span className="flex size-full items-center justify-center text-muted-foreground/50">
      <HugeiconsIcon icon={itemIcon} strokeWidth={1.5} className={iconClassName} />
    </span>
  )
}

/** A professional's service: name and a quiet line on top, a large photo in its own rounded panel, then the price and a Book pill. */
export function ServiceCard({ dish, canOrder, inRow = false }: { dish: StoreDish; canOrder: boolean; /** In a row that itself swipes sideways: the photo stays still (a swipe moves the row) and says how many there are. */ inRow?: boolean }) {
  const t = useT()
  // Clothes are photographed standing up, so a clothing shop's photo is taller than wide.
  const shape = useStoreTerms().fashion ? "aspect-4/5" : "aspect-5/4"
  const off = offerPercent(dish)
  const photos = dishPhotos(dish)

  return (
    <Card data-service-card className={cn("@container h-full gap-0 rounded-lg p-5", !dish.isAvailable && "opacity-70")}>
      <DishTrigger id={dish.id} className="block rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
        <h3 className="truncate text-lg leading-[1.2] font-bold tracking-[-0.02em] @[18.5rem]:text-[21px]">{dish.name}</h3>
        <ServiceFacts dish={dish} />
      </DishTrigger>
      <div className="relative mt-[18px] overflow-hidden rounded-sm bg-muted">
        {photos.length > 1 && !inRow ? (
          <PhotoCarousel
            photos={photos}
            name={dish.name}
            imageClassName={shape}
            wrap={(image, i) => (
              <DishTrigger id={dish.id} tabIndex={i === 0 ? undefined : -1} aria-label={t("View {name}", { name: dish.name })} className="block focus-visible:opacity-90 focus-visible:outline-none">
                {image}
              </DishTrigger>
            )}
          />
        ) : (
          <DishTrigger id={dish.id} aria-label={t("View {name}", { name: dish.name })} className={cn("relative block focus-visible:opacity-90 focus-visible:outline-none", shape)}>
            <Photo src={photos[0]} iconClassName="size-12" />
          </DishTrigger>
        )}
        {!dish.isAvailable ? (
          <Badge variant="secondary" className="pointer-events-none absolute top-3 left-3">{t("Not available right now")}</Badge>
        ) : off !== null ? (
          <Badge className="pointer-events-none absolute top-3 left-3">{t("{percent}% off", { percent: off })}</Badge>
        ) : null}
        {inRow && photos.length > 1 ? (
          <Badge variant="secondary" aria-hidden className="pointer-events-none absolute right-2.5 bottom-2.5 bg-background/90">
            <HugeiconsIcon icon={Album02Icon} strokeWidth={2} />
            {photos.length}
          </Badge>
        ) : null}
      </div>
      <PriceAndBook dish={dish} canOrder={canOrder} className="pt-[18px]" />
    </Card>
  )
}

/** The same service in a short, wide card: photo on the left, everything else beside it. Makes a long list quick to scan on a phone. */
export function CompactServiceCard({ dish, canOrder }: { dish: StoreDish; canOrder: boolean }) {
  const t = useT()
  const off = offerPercent(dish)
  return (
    <Card data-service-card className={cn("h-full flex-row gap-3.5 rounded-lg p-3", !dish.isAvailable && "opacity-70")}>
      <DishTrigger id={dish.id} aria-label={t("View {name}", { name: dish.name })} className="relative block min-h-26 w-28 shrink-0 max-[23.7rem]:w-24 max-[22.4rem]:w-20 overflow-hidden rounded-sm bg-muted focus-visible:opacity-90 focus-visible:outline-none">
        <Photo src={dishPhotos(dish)[0]} iconClassName="size-8" />
        {off !== null && dish.isAvailable ? <Badge className="pointer-events-none absolute top-1.5 left-1.5">{t("{percent}% off", { percent: off })}</Badge> : null}
      </DishTrigger>
      <div className="flex min-w-0 flex-1 flex-col">
        <DishTrigger id={dish.id} className="block rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
          <h3 className="line-clamp-2 text-base leading-[1.2] font-bold tracking-[-0.02em]">{dish.name}</h3>
          <ServiceFacts dish={dish} />
        </DishTrigger>
        <PriceAndBook dish={dish} canOrder={canOrder} className="gap-2 pt-2" />
      </div>
    </Card>
  )
}

/**
 * A titled list of service cards, used where shops show a sideways row of small tiles. On the phone home screen `layout` is "row"
 * (large cards that swipe sideways, for the popular ones) or "compact" (short cards, for the full list).
 */
export function ServiceSection({ title, subtitle, href, dishes, canOrder, layout = "grid", className }: { title?: string; subtitle?: string; href?: string; dishes: StoreDish[]; canOrder: boolean; layout?: "grid" | "row" | "compact"; className?: string }) {
  const t = useT()
  return (
    <section className={cn("mt-6 px-4", className)}>
      {title ? (
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight md:text-2xl">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
          {href ? <Link href={href} className="shrink-0 text-sm font-semibold text-primary hover:underline">{t("See all")}</Link> : null}
        </div>
      ) : null}
      <ul
        className={
          layout === "row"
            ? // "relative" keeps the screen-reader text of cards further along inside the row; without it they widen the whole page on a phone.
              "relative -mx-4 -mt-1 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : layout === "compact"
              ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
              : SERVICE_GRID
        }
      >
        {dishes.map((d) => (
          // A single card takes the full width; with more, the edge of the next one shows there is more to swipe to.
          <li key={d.id} className={layout === "row" ? cn("shrink-0 snap-start", dishes.length > 1 ? "w-[min(82%,19rem)]" : "w-full") : "min-w-0"}>
            {layout === "compact" ? <CompactServiceCard dish={d} canOrder={canOrder} /> : <ServiceCard dish={d} canOrder={canOrder} inRow={layout === "row"} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

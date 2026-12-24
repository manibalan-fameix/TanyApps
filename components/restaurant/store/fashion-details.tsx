"use client"

import Link from "next/link"
import { useId, useRef, useState } from "react"

import { RentDatePicker } from "@/components/restaurant/store/rent-date-picker"
import { readRental } from "@/lib/restaurant/rental"
import {
  ArrowRight01Icon, CashIcon, DeliveryTruck01Icon, FavouriteIcon, RulerIcon, ShoppingBag01Icon, StarIcon, Store01Icon, TShirtIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { useCart } from "@/components/restaurant/cart-provider"
import { DishImage } from "@/components/restaurant/store/dish-card"
import { useFavourites } from "@/components/restaurant/store/favourites"
import { PhotoCarousel } from "@/components/restaurant/store/photo-carousel"
import { ServiceReviews } from "@/components/restaurant/store/service-reviews"
import { SizeChartSheet } from "@/components/restaurant/store/size-chart"
import { TryOnSheet } from "@/components/restaurant/store/try-on-sheet"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { getSizeChart, readFashion } from "@/lib/restaurant/fashion"
import { formatRupees } from "@/lib/restaurant/menu"
import { type StoreDish, dishPhotos, offerPercent } from "@/lib/restaurant/storefront"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

/** Another colour of the same style, or a similar piece. */
export type FashionLink = { id: string; name: string; imageUrl: string | null; price: number; compareAt: number | null; colour: { name: string; hex: string } | null }

/** What this shop offers at checkout, so the page can say it plainly. Only what the owner has switched on. */
export type FashionPerks = { delivery: boolean; pickup: boolean; cod: boolean; radiusKm: number | null; freeDeliveryAbove: number | null }

const SPECS_SHOWN = 6

/**
 * A clothing shop's product page, laid out like the big fashion sites: every photo, brand and name, rating, price with the saving,
 * the other colours of the style, sizes with a size chart, Add to bag and Wishlist, what the shop offers, then product details,
 * size and fit, material and care, specifications, customer reviews and similar pieces.
 */
export function FashionDetails({
  dish, canOrder, category, colours, similar, perks, tryOn, themeVars,
}: {
  dish: StoreDish
  canOrder: boolean
  category: { name: string; slug: string } | null
  /** Every colour of this style, this one included, in the shop's order. Empty when the piece has no other colours. */
  colours: FashionLink[]
  similar: FashionLink[]
  perks: FashionPerks
  /** Customers can try this piece on: the owner switched it on and the try-on service is set up. */
  tryOn: boolean
  themeVars: React.CSSProperties
}) {
  const t = useT()
  const cart = useCart()
  const fav = useFavourites()
  const reviewsRef = useRef<HTMLDivElement>(null)
  const sizesId = useId()
  const f = readFashion(dish.details.fashion)
  const photos = dishPhotos(dish)
  const chart = getSizeChart(f.sizeChart)
  const sizes = dish.portions.map((p) => p.label)
  const isOut = (size: string) => f.soldOutSizes.some((s) => s.toLowerCase() === size.toLowerCase())
  const [size, setSize] = useState<string | null>(dish.portions.length === 1 && !isOut(sizes[0]) ? sizes[0] : null)
  const [missing, setMissing] = useState(false)
  const [chartOpen, setChartOpen] = useState(false)
  const [tryOnOpen, setTryOnOpen] = useState(false)
  const [showAllSpecs, setShowAllSpecs] = useState(false)
  // A piece the shop rents out: the customer picks the day they collect it.
  const rental = readRental(dish.details.rental)
  const [rentFrom, setRentFrom] = useState<string | null>(null)
  const [missingDate, setMissingDate] = useState(false)
  const datesId = useId()
  const chosen = dish.portions.find((p) => p.label === size)
  const price = chosen?.price ?? (dish.portions.length ? Math.min(...dish.portions.map((p) => p.price)) : dish.price)
  const off = offerPercent({ price, compareAt: dish.compareAt })
  const inBag = cart.lines.some((l) => l.itemId === dish.id && (sizes.length === 0 || l.portion === size) && (!rental || l.rentFrom === rentFrom))
  const saved = fav.has(dish.id)
  const allOut = sizes.length > 0 && sizes.every(isOut)
  const available = dish.isAvailable && !allOut
  const rating = dish.rating ?? null
  const specs = f.specs
  const shownSpecs = showAllSpecs ? specs : specs.slice(0, SPECS_SHOWN)

  function add() {
    if (sizes.length > 0 && !chosen) {
      setMissing(true)
      document.getElementById(sizesId)?.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }
    if (rental && !rentFrom) {
      setMissingDate(true)
      document.getElementById(datesId)?.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }
    if (rental && cart.lines.length > 0 && !cart.renting) {
      toast.warning(t("Your bag has things to buy. Place that order first, or empty the bag to rent."))
      return
    }
    if (!rental && cart.renting) {
      toast.warning(t("Your bag has pieces to rent. Place that order first, or empty the bag to buy."))
      return
    }
    cart.add({ itemId: dish.id, name: dish.name, portion: chosen?.label ?? null, price, rentFrom: rental ? rentFrom : null })
    toast.success(t("Added to bag"))
  }

  function toggleWishlist() {
    fav.toggle(dish.id)
    toast.success(saved ? t("Removed from wishlist") : t("Saved to wishlist"))
  }

  const bagButton = inBag ? (
    <Link href="/cart" className={cn(buttonVariants({ size: "lg" }), "flex-1 gap-2")}>
      {t("Go to bag")}
      <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4" />
    </Link>
  ) : (
    <Button type="button" size="lg" className="flex-1 gap-2" disabled={!canOrder || !available} onClick={add}>
      <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} className="size-4" />
      {!available ? t("Sold out") : rental ? t("Rent for these dates") : t("Add to bag")}
    </Button>
  )
  const wishButton = (
    <Button type="button" size="lg" variant="outline" className="gap-2" aria-pressed={saved} onClick={toggleWishlist}>
      <HugeiconsIcon icon={FavouriteIcon} strokeWidth={2} className={cn("size-4", saved && "fill-primary text-primary")} />
      {saved ? t("Wishlisted") : t("Wishlist")}
    </Button>
  )

  const perkRows = rental ? [
    { icon: Store01Icon, text: t("Collect it on your pickup day and bring it back by the return day") },
    rental.deposit > 0 ? { icon: CashIcon, text: t("The deposit comes back when the piece is returned in good condition") } : null,
  ].filter((r): r is { icon: typeof CashIcon; text: string } => r !== null) : [
    perks.delivery ? { icon: DeliveryTruck01Icon, text: perks.radiusKm ? t("Home delivery up to {km} km from the store", { km: perks.radiusKm }) : t("Home delivery available") } : null,
    perks.delivery && perks.freeDeliveryAbove ? { icon: DeliveryTruck01Icon, text: t("Free delivery on orders above {amount}", { amount: formatRupees(perks.freeDeliveryAbove) }) } : null,
    perks.cod ? { icon: CashIcon, text: t("Pay on delivery available") } : null,
    perks.pickup ? { icon: Store01Icon, text: t("Order online, pick up at the store") } : null,
  ].filter((r): r is { icon: typeof CashIcon; text: string } => r !== null)

  return (
    <div className="pb-24 md:pb-0">
      <nav aria-label={t("Breadcrumb")} className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href={rental ? "/rent" : "/"} className="hover:text-foreground">{rental ? t("Rent") : t("Home")}</Link>
        {category ? (
          <>
            <span aria-hidden>/</span>
            <Link href={`/category/${category.slug}`} className="hover:text-foreground">{category.name}</Link>
          </>
        ) : null}
        <span aria-hidden>/</span>
        <span className="line-clamp-1 font-medium text-foreground">{dish.name}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
        {/* Photos: swipe on a phone, every photo in two columns on a computer. */}
        <div className="relative self-start">
          <div className="lg:hidden">
            {photos.length > 1 ? (
              <PhotoCarousel photos={photos} name={dish.name} className="-mx-4 sm:mx-0 sm:rounded-2xl" imageClassName="aspect-[3/4]" />
            ) : (
              <DishImage src={dish.imageUrl} eager className="-mx-4 aspect-[3/4] sm:mx-0 sm:rounded-2xl" />
            )}
          </div>
          <ul className="hidden grid-cols-2 gap-2 lg:grid">
            {(photos.length ? photos : [null]).map((url, i) => (
              <li key={url ?? "none"} className={cn("overflow-hidden rounded-xl bg-muted", photos.length === 1 && "col-span-2")}>
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer" className="group block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={i === 0 ? dish.name : ""} loading={i < 2 ? "eager" : "lazy"} className="aspect-[3/4] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  </a>
                ) : (
                  <DishImage src={null} className="aspect-[3/4]" />
                )}
              </li>
            ))}
          </ul>
          <div className="absolute top-3 left-3 flex gap-2 lg:top-4 lg:left-4">
            {dish.isFeatured ? <Badge>{t("Bestseller")}</Badge> : null}
            {!available ? <Badge variant="secondary">{t("Sold out")}</Badge> : null}
          </div>
        </div>

        <section className="min-w-0">
          {dish.details.brand ? <p className="text-lg font-bold tracking-tight uppercase">{dish.details.brand}</p> : null}
          <h1 className={cn("text-xl leading-snug text-muted-foreground", !dish.details.brand && "font-bold text-foreground")}>{dish.name}</h1>
          {rating ? (
            <button
              type="button"
              onClick={() => reviewsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="mt-3 inline-flex items-center gap-2 rounded-md border border-border px-2.5 py-1 text-sm hover:border-foreground/40"
            >
              <span className="flex items-center gap-1 font-semibold">
                {rating.value.toFixed(1)}
                <HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden className="size-3.5 fill-primary text-primary" />
              </span>
              <span aria-hidden className="h-3.5 w-px bg-border" />
              <span className="text-muted-foreground">{t.n(rating.count, "{n} rating", "{n} ratings")}</span>
            </button>
          ) : null}

          <div className="mt-4 border-t border-border pt-4">
            <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <span className="text-2xl font-bold">{formatRupees(price)}</span>
              {rental ? <span className="text-base text-muted-foreground">{t.n(rental.days, "for {n} day", "for {n} days")}</span> : null}
              {off !== null ? (
                <>
                  <span className="text-base text-muted-foreground">
                    {t("MRP")} <span className="line-through">{formatRupees(dish.compareAt!)}</span>
                  </span>
                  <span className="text-base font-bold text-primary">{t("({percent}% OFF)", { percent: off })}</span>
                </>
              ) : null}
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">{t("Inclusive of all taxes")}</p>
            {rental && rental.deposit > 0 ? <p className="mt-2 text-sm">{t("Refundable deposit {amount}", { amount: formatRupees(rental.deposit) })}</p> : null}
            {dish.fewLeft && available && !rental ? <p className="mt-2 text-sm font-semibold text-destructive">{t("Hurry, only {n} left", { n: dish.fewLeft })}</p> : null}
          </div>

          {colours.length > 1 || f.colour ? (
            <div className="mt-6">
              <p className="text-sm font-bold tracking-wide uppercase">
                {colours.length > 1 ? t("More colours") : t("Colour")}
                {f.colour ? <span className="ml-2 font-normal tracking-normal text-muted-foreground normal-case">{f.colour.name}</span> : null}
              </p>
              {colours.length > 1 ? (
                <ul className="mt-3 flex flex-wrap gap-2.5">
                  {colours.map((c) => {
                    const here = c.id === dish.id
                    return (
                      <li key={c.id}>
                        <Link
                          href={`/dish/${c.id}`}
                          aria-current={here ? "page" : undefined}
                          title={c.colour?.name ?? c.name}
                          className={cn("block w-16 overflow-hidden rounded-lg border-2 transition-colors", here ? "border-primary" : "border-transparent hover:border-border")}
                        >
                          <DishImage src={c.imageUrl} className="aspect-[3/4]" />
                          {c.colour ? (
                            <span className="flex items-center justify-center gap-1 bg-background py-1 text-[11px] leading-none">
                              <span aria-hidden className="size-2.5 shrink-0 rounded-full border border-border" style={{ backgroundColor: c.colour.hex }} />
                              <span className="truncate">{c.colour.name}</span>
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              ) : f.colour ? (
                <span aria-hidden className="mt-3 block size-8 rounded-full border border-border" style={{ backgroundColor: f.colour.hex }} />
              ) : null}
            </div>
          ) : null}

          {sizes.length > 0 ? (
            <div id={sizesId} className="mt-6 scroll-mt-24">
              <div className="flex items-center gap-5">
                <p className="text-sm font-bold tracking-wide uppercase">{t("Select size")}</p>
                {chart ? (
                  <button type="button" onClick={() => setChartOpen(true)} className="inline-flex items-center gap-1 text-sm font-bold tracking-wide text-primary uppercase hover:underline">
                    <HugeiconsIcon icon={RulerIcon} strokeWidth={2} className="size-4" />
                    {t("Size chart")}
                    <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2.5" role="radiogroup" aria-label={t("Select size")}>
                {dish.portions.map((p) => {
                  const out = isOut(p.label)
                  const on = size === p.label
                  return (
                    <button
                      key={p.label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={out}
                      onClick={() => {
                        setSize(p.label)
                        setMissing(false)
                      }}
                      className={cn(
                        "flex h-12 min-w-12 items-center justify-center rounded-full border px-3 text-sm font-semibold transition-colors",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-foreground",
                        out && "cursor-not-allowed border-dashed text-muted-foreground line-through opacity-60 hover:border-border",
                      )}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>
              {missing ? <p role="alert" className="mt-2 text-sm font-medium text-destructive">{t("Please select a size")}</p> : null}
              {new Set(dish.portions.map((p) => p.price)).size > 1 && chosen ? <p className="mt-2 text-sm text-muted-foreground">{t("Size {size}: {price}", { size: chosen.label, price: formatRupees(chosen.price) })}</p> : null}
            </div>
          ) : null}

          {rental ? (
            <div id={datesId} className="mt-6 scroll-mt-24">
              <p className="mb-3 text-sm font-bold tracking-wide uppercase">{t("Pickup date")}</p>
              <RentDatePicker itemId={dish.id} terms={rental} value={rentFrom} error={missingDate} onChange={(d) => { setRentFrom(d); setMissingDate(false) }} />
              {missingDate ? <p role="alert" className="mt-2 text-sm font-medium text-destructive">{t("Please pick a pickup date")}</p> : null}
            </div>
          ) : null}

          {tryOn ? (
            <Button type="button" size="lg" variant="outline" className="mt-6 w-full gap-2" onClick={() => setTryOnOpen(true)}>
              <HugeiconsIcon icon={TShirtIcon} strokeWidth={2} className="size-4" />
              {t("Try it on")}
            </Button>
          ) : null}

          <div className="mt-6 hidden gap-3 md:flex">
            {bagButton}
            {wishButton}
          </div>
          {!canOrder ? <p className="mt-3 text-sm text-muted-foreground">{t("We are not taking online orders right now. Please call us.")}</p> : null}

          {perkRows.length ? (
            <ul className="mt-6 grid gap-3 border-t border-border pt-5 text-sm">
              {perkRows.map((r) => (
                <li key={r.text} className="flex items-center gap-3">
                  <HugeiconsIcon icon={r.icon} strokeWidth={1.8} className="size-5 shrink-0 text-muted-foreground" />
                  <span>{r.text}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-6 grid gap-5 border-t border-border pt-5 text-sm">
            <h2 className="text-sm font-bold tracking-wide uppercase">{t("Product details")}</h2>
            {dish.description ? <p className="-mt-2 leading-6 text-muted-foreground">{dish.description}</p> : null}
            {f.fit || f.sizeNote ? (
              <div>
                <h3 className="font-semibold">{t("Size & fit")}</h3>
                {f.fit ? <p className="mt-1 text-muted-foreground">{f.fit}</p> : null}
                {f.sizeNote ? <p className="mt-0.5 text-muted-foreground">{f.sizeNote}</p> : null}
              </div>
            ) : null}
            {f.material || f.care ? (
              <div>
                <h3 className="font-semibold">{t("Material & care")}</h3>
                {f.material ? <p className="mt-1 text-muted-foreground">{f.material}</p> : null}
                {f.care ? <p className="mt-0.5 text-muted-foreground">{f.care}</p> : null}
              </div>
            ) : null}
            {specs.length ? (
              <div>
                <h3 className="font-semibold">{t("Specifications")}</h3>
                <dl className="mt-2 grid grid-cols-2 gap-x-8">
                  {shownSpecs.map((s) => (
                    <div key={s.label} className="border-b border-border py-2.5">
                      <dt className="text-xs text-muted-foreground">{t(s.label)}</dt>
                      <dd className="mt-0.5 font-medium break-words">{s.value}</dd>
                    </div>
                  ))}
                </dl>
                {specs.length > SPECS_SHOWN ? (
                  <button type="button" onClick={() => setShowAllSpecs((v) => !v)} className="mt-3 text-sm font-bold text-primary hover:underline">
                    {showAllSpecs ? t("See less") : t("See more")}
                  </button>
                ) : null}
              </div>
            ) : null}
            {dish.details.sku ? (
              <p>
                {t("Product code")}: <span className="font-semibold">{dish.details.sku}</span>
              </p>
            ) : null}
          </div>

          {rating ? (
            <div ref={reviewsRef} className="mt-6 scroll-mt-24 border-t border-border pt-5">
              <h2 className="text-sm font-bold tracking-wide uppercase">{t("Ratings & reviews")}</h2>
              <ServiceReviews itemId={dish.id} rating={rating} />
            </div>
          ) : null}
        </section>
      </div>

      {similar.length ? (
        <section className="mt-12">
          <h2 className="text-lg font-bold tracking-tight uppercase">{t("Similar products")}</h2>
          <ul className="-mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5 [&::-webkit-scrollbar]:hidden">
            {similar.map((s) => {
              const sOff = offerPercent(s)
              return (
                <li key={s.id} className="w-40 shrink-0 snap-start sm:w-auto">
                  <Link href={`/dish/${s.id}`} className="group block">
                    <div className="overflow-hidden rounded-xl">
                      <DishImage src={s.imageUrl} className="aspect-[3/4] transition-transform duration-500 group-hover:scale-105" />
                    </div>
                    <p className="mt-2 line-clamp-1 text-sm font-medium">{s.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-sm">
                      <span className="font-bold">{formatRupees(s.price)}</span>
                      {sOff !== null ? (
                        <>
                          <span className="text-xs text-muted-foreground line-through">{formatRupees(s.compareAt!)}</span>
                          <span className="text-xs font-bold text-primary">{t("{percent}% off", { percent: sOff })}</span>
                        </>
                      ) : null}
                    </p>
                  </Link>
                </li>
              )
            })}
          </ul>
          {category ? (
            <Link href={`/category/${category.slug}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-5")}>
              {t("More in {category}", { category: category.name })}
              <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
            </Link>
          ) : null}
        </section>
      ) : null}

      {/* On a phone the two buttons stay at the bottom of the screen, in place of the shop's tab bar. */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-[calc(0.75rem+var(--safe-area-inset-bottom,0px))] backdrop-blur md:hidden">
        {wishButton}
        {bagButton}
      </div>

      {tryOn ? <TryOnSheet open={tryOnOpen} onOpenChange={setTryOnOpen} itemId={dish.id} name={dish.name} photo={photos[0] ?? null} themeVars={themeVars} /> : null}

      {chart ? (
        <SizeChartSheet
          open={chartOpen}
          onOpenChange={setChartOpen}
          chart={chart}
          name={dish.name}
          photo={photos[0] ?? null}
          price={price}
          sizes={sizes}
          soldOut={f.soldOutSizes}
          selected={size}
          onSelect={(s) => {
            setSize(s)
            setMissing(false)
          }}
          themeVars={themeVars}
        />
      ) : null}
    </div>
  )
}

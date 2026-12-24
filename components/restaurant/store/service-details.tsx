"use client"

import Link from "next/link"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import {
  Add01Icon,
  ArrowExpand01Icon,
  Bathtub01Icon,
  Cancel01Icon,
  CarParking01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Globe02Icon,
  DropletIcon,
  Home01Icon,
  Invoice01Icon,
  MinusSignIcon,
  PlugSocketIcon,
  StarIcon,
  Tick02Icon,
  ToolsIcon,
  TowelsIcon,
  UserCheck01Icon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import { useCart } from "@/components/restaurant/cart-provider"
import { BeforeAfter } from "@/components/restaurant/store/before-after"
import { FavouriteButton } from "@/components/restaurant/store/favourites"
import { PhotoCarousel } from "@/components/restaurant/store/photo-carousel"
import { ServiceReviews } from "@/components/restaurant/store/service-reviews"
import { PastWork, Reels } from "@/components/restaurant/store/service-work"
import { useItemIcon, useStoreTerms } from "@/components/restaurant/store/terms-context"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { durationLabel } from "@/lib/experts/settings"
import { formatRupees } from "@/lib/restaurant/menu"
import { type StoreDish, dishPhotos, offerPercent } from "@/lib/restaurant/storefront"
import { cn } from "@/lib/utils"

/** A picture for what the owner asks the customer to have ready, picked from the words they typed. */
const NEED_ICONS: [RegExp, IconSvgElement][] = [
  [/parking|vehicle/i, CarParking01Icon],
  [/towel|cloth|sheet/i, TowelsIcon],
  [/bath|tub|shower/i, Bathtub01Icon],
  [/water|tap|bucket/i, DropletIcon],
  [/power|plug|socket|electric|current/i, PlugSocketIcon],
  [/wi-?fi|internet/i, Wifi01Icon],
  [/bill|record|card|paper|document|certificate/i, Invoice01Icon],
  [/space|room|area|corner|table/i, ArrowExpand01Icon],
  [/someone|adult|owner|person|you\b/i, UserCheck01Icon],
  [/home|house|gate|lift/i, Home01Icon],
]
const needIcon = (text: string) => NEED_ICONS.find(([words]) => words.test(text))?.[1] ?? CheckmarkCircle02Icon

/** One band of the page: a bold title over its content, set apart from the one above by a grey bar. */
function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="border-t-8 border-muted px-5 py-7 sm:px-7">
      <h3 className="text-xl leading-tight font-bold tracking-[-0.02em]">{title}</h3>
      {children}
    </section>
  )
}

function CheckList({ items, covered }: { items: string[]; covered: boolean }) {
  return (
    <ul className="mt-4 grid gap-3">
      {items.map((text) => (
        <li key={text} className="flex items-start gap-3 text-[15px] leading-6">
          <HugeiconsIcon icon={covered ? Tick02Icon : Cancel01Icon} strokeWidth={2.5} aria-hidden className={cn("mt-0.5 size-5 shrink-0", covered ? "text-success" : "text-destructive")} />
          <span className="min-w-0 break-words text-muted-foreground">{text}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Everything about one service: photos, price and options, then whatever the professional filled in (results, what is covered,
 * equipment, what to have ready) and the reviews of this service. In the pop-up the price and Book stay at the bottom.
 */
export function ServiceDetails({ dish, canOrder, category, variant = "page" }: { dish: StoreDish; canOrder: boolean; category: { name: string; slug: string } | null; variant?: "page" | "modal" }) {
  const t = useT()
  const cart = useCart()
  const itemIcon = useItemIcon()
  const { online } = useStoreTerms()
  const reviewsId = useId()
  const reviewsRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [titleGone, setTitleGone] = useState(false)
  const modal = variant === "modal"
  const Heading = modal ? "h2" : "h1"

  // In the pop-up, the name moves to a bar at the top once the big title has scrolled under it.
  useEffect(() => {
    const root = scrollerRef.current
    const heading = headingRef.current
    if (!root || !heading) return
    const watcher = new IntersectionObserver(
      ([entry]) => setTitleGone(!entry.isIntersecting && entry.boundingClientRect.top < root.getBoundingClientRect().top + 64),
      { root, rootMargin: "-64px 0px 0px 0px" },
    )
    watcher.observe(heading)
    return () => watcher.disconnect()
  }, [])

  const [option, setOption] = useState(dish.portions[0]?.label ?? null)
  const chosen = dish.portions.find((p) => p.label === option) ?? dish.portions[0]
  const portion = chosen?.label ?? null
  const price = chosen?.price ?? dish.price
  const qty = cart.lines.find((l) => l.itemId === dish.id && l.portion === portion)?.qty ?? 0
  const photos = dishPhotos(dish)
  const off = dish.portions.length ? null : offerPercent(dish)
  const guide = dish.details.guide
  const covered = guide?.covered ?? []
  const notCovered = guide?.notCovered ?? []
  const needs = guide?.needs ?? []
  const equipment = guide?.equipment ?? []
  const results = guide?.results ?? []
  const work = guide?.work ?? []
  const reels = guide?.reels ?? []
  const rating = dish.rating
  const time = dish.details.durationMinutes ? durationLabel(dish.details.durationMinutes) : null

  const booking = !canOrder ? (
    <p className="text-sm text-muted-foreground">{t("We are not taking bookings right now. Please call us.")}</p>
  ) : !dish.isAvailable ? (
    <p className="text-sm text-muted-foreground">{t("Not available right now")}</p>
  ) : (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-lg leading-tight font-bold tracking-tight" aria-live="polite">{formatRupees(price * Math.max(1, qty))}</p>
        {portion || time ? <p className="truncate text-[13px] text-muted-foreground">{portion ?? time}</p> : null}
      </div>
      {qty > 0 ? (
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-11 items-center rounded-full border">
            <Button type="button" variant="ghost" size="icon" className="size-10 rounded-full" aria-label={t("Decrease {name}", { name: dish.name })} onClick={() => cart.setQty(dish.id, portion, qty - 1)}>
              <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2.5} className="size-4" />
            </Button>
            <span className="min-w-5 text-center text-[15px] font-semibold tabular-nums" aria-live="polite">{qty}</span>
            <Button type="button" variant="ghost" size="icon" className="size-10 rounded-full" aria-label={t("Increase {name}", { name: dish.name })} disabled={qty >= 20} onClick={() => cart.setQty(dish.id, portion, qty + 1)}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2.5} className="size-4" />
            </Button>
          </div>
          <Link href="/cart" className={cn(buttonVariants({ size: "lg" }), "h-11 rounded-full px-5")}>{t("Continue")}</Link>
        </div>
      ) : (
        <Button type="button" size="lg" className="h-11 shrink-0 rounded-full px-9" aria-label={t("Book {name}", { name: dish.name })} onClick={() => cart.add({ itemId: dish.id, name: dish.name, portion, price })}>
          {t("Book")}
        </Button>
      )}
    </div>
  )

  const body = (
    <>
      <div className="relative">
        {photos.length > 1 ? (
          <PhotoCarousel photos={photos} name={dish.name} imageClassName="aspect-4/3 sm:aspect-2/1" />
        ) : photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photos[0]} alt={dish.name} className="block aspect-4/3 w-full bg-muted object-cover sm:aspect-2/1" />
        ) : (
          <div className="flex aspect-16/10 items-center justify-center bg-muted text-muted-foreground/50">
            <HugeiconsIcon icon={itemIcon} strokeWidth={1.5} className="size-16" />
          </div>
        )}
        {off !== null ? <Badge className="absolute top-4 left-4">{t("{percent}% off", { percent: off })}</Badge> : null}
        <FavouriteButton dishId={dish.id} name={dish.name} className="absolute right-4 bottom-4" />
      </div>

      <div className="px-5 pt-6 pb-7 sm:px-7">
        {category ? <Link href={`/category/${category.slug}`} className="text-[13px] font-medium text-muted-foreground hover:text-foreground">{category.name}</Link> : null}
        <Heading ref={headingRef} className="mt-1 text-2xl leading-[1.15] font-bold tracking-[-0.025em] break-words sm:text-[28px]">{dish.name}</Heading>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-muted-foreground">
          {rating ? (
            <a
              href={`#${reviewsId}`}
              onClick={(e) => {
                e.preventDefault()
                reviewsRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
              }}
              className="flex items-center gap-1 text-foreground underline decoration-border decoration-dotted underline-offset-4 hover:decoration-foreground"
            >
              <HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden className="size-4 fill-current" />
              <span className="sr-only">{t("Rated {value} out of 5", { value: rating.value.toFixed(1) })}</span>
              <span aria-hidden>{rating.value.toFixed(1)}</span> ({t.n(rating.count, "{n} rating", "{n} ratings")})
            </a>
          ) : null}
          {time ? (
            <span className="flex items-center gap-1">
              <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} aria-hidden className="size-4" />
              {time}
            </span>
          ) : null}
          <span className="flex items-center gap-1">
            <HugeiconsIcon icon={online ? Globe02Icon : Home01Icon} strokeWidth={2} aria-hidden className="size-4" />
            {t(online ? msg("Done online") : msg("At your place"))}
          </span>
        </div>
        {dish.description ? <p className="mt-3 text-[15px] leading-6 break-words text-muted-foreground">{dish.description}</p> : null}
        {off !== null ? (
          <p className="mt-3 text-[15px]">
            <span className="font-semibold">{formatRupees(dish.price)}</span> <span className="text-muted-foreground line-through">{formatRupees(dish.compareAt!)}</span>
          </p>
        ) : null}

        {dish.portions.length > 0 ? (
          <div role="radiogroup" aria-label={t("Options")} className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {dish.portions.map((p) => {
              const on = p.label === portion
              return (
                <button
                  key={p.label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setOption(p.label)}
                  className={cn("rounded-lg border p-3 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none", on ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")}
                >
                  <span className="block text-sm font-medium break-words">{p.label}</span>
                  <span className="mt-0.5 block text-[15px] font-bold">{formatRupees(p.price)}</span>
                </button>
              )
            })}
          </div>
        ) : null}
        {modal ? null : <div className="mt-6 rounded-lg border p-4">{booking}</div>}
      </div>

      {results.length ? (
        <Section title={t("See the difference yourself")}>
          <div className={cn("mt-4 grid gap-3", results.length > 1 && "sm:grid-cols-2")}>
            {results.map((r) => (
              <BeforeAfter key={r.before + r.after} before={r.before} after={r.after} className={results.length > 1 ? "aspect-4/3 sm:aspect-square" : "aspect-4/3"} />
            ))}
          </div>
        </Section>
      ) : null}

      {reels.length ? (
        <Section title={t("Reels")}>
          <Reels reels={reels} />
        </Section>
      ) : null}

      {work.length ? (
        <Section title={t("Past work")}>
          <PastWork photos={work} name={dish.name} />
        </Section>
      ) : null}

      {covered.length ? (
        <Section title={t("What is covered")}>
          <CheckList items={covered} covered />
        </Section>
      ) : null}
      {notCovered.length ? (
        <Section title={t("What isn't covered")}>
          <CheckList items={notCovered} covered={false} />
        </Section>
      ) : null}

      {equipment.length ? (
        <Section title={t("Our equipment")}>
          <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-5">
            {equipment.map((e) => (
              <li key={e.name + e.photo} className="min-w-0 text-center">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
                  {e.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.photo} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <HugeiconsIcon icon={ToolsIcon} strokeWidth={1.5} aria-hidden className="size-8" />
                  )}
                </div>
                <p className="mt-2 text-[13px] leading-[1.35] font-medium break-words">{e.name}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {needs.length ? (
        <Section title={t("What we will need from you")}>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {needs.map((text) => (
              <li key={text} className="flex min-w-0 flex-col gap-3 rounded-lg bg-muted p-4">
                <HugeiconsIcon icon={needIcon(text)} strokeWidth={1.75} aria-hidden className="size-7" />
                <p className="text-sm leading-[1.35] font-semibold break-words">{text}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {rating ? (
        <div ref={reviewsRef} className="scroll-mt-20">
          <Section id={reviewsId} title={t("Customer reviews")}>
            <ServiceReviews itemId={dish.id} rating={rating} />
          </Section>
        </div>
      ) : null}
    </>
  )

  if (!modal) return <div className="mx-auto max-w-3xl overflow-hidden rounded-xl border bg-card">{body}</div>
  return (
    <>
      {/* "relative" keeps hidden screen-reader text inside this scroller, so the bar below never moves. */}
      <div ref={scrollerRef} className="relative isolate min-h-0 flex-1 overflow-y-auto overscroll-contain">{body}</div>
      {/* The name is already read out as the pop-up's title, so this copy is for the eye only. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 flex h-16 items-center border-b bg-popover pr-16 pl-5 transition-[opacity,translate] duration-200 motion-reduce:transition-none sm:pl-7",
          titleGone ? "opacity-100" : "-translate-y-2 opacity-0",
        )}
      >
        <p className="truncate text-lg font-bold tracking-[-0.02em]">{dish.name}</p>
      </div>
      <div className="shrink-0 border-t bg-popover px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-7">{booking}</div>
    </>
  )
}

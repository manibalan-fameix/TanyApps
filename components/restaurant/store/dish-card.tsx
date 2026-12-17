"use client"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import { DishTrigger } from "@/components/restaurant/store/dish-popup"
import { useState } from "react"
import { ArrowRight01Icon, Clock01Icon, Medal01Icon, Package01Icon, Restaurant01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { AddControl } from "@/components/restaurant/store/add-control"
import { FavouriteButton } from "@/components/restaurant/store/favourites"
import { Badge } from "@/components/ui/badge"
import { durationLabel } from "@/lib/experts/settings"
import { formatRupees } from "@/lib/restaurant/menu"
import { type StoreDish, offerPercent } from "@/lib/restaurant/storefront"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { useItemIcon, useStoreTerms } from "@/components/restaurant/store/terms-context"

export function DishImage({ src, className, eager = false }: { src: string | null; className?: string; eager?: boolean }) {
  const itemIcon = useItemIcon()
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="absolute inset-0 size-full object-cover" loading={eager ? "eager" : "lazy"} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/40">
          <HugeiconsIcon icon={itemIcon} className="size-10" />
        </div>
      )}
    </div>
  )
}

export function PriceBlock({ dish, price }: { dish: StoreDish; price?: number }) {
  const t = useT()
  const shown = price ?? (dish.portions.length ? Math.min(...dish.portions.map((p) => p.price)) : dish.price)
  const off = offerPercent(dish)
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 font-medium">
      {dish.portions.length > 1 && price === undefined ? <span className="text-xs font-normal text-muted-foreground">{t("from")}</span> : null}
      <span>{formatRupees(shown)}</span>
      {off !== null ? (
        <>
          {dish.portions.length === 0 ? <span className="text-sm font-normal text-muted-foreground line-through">{formatRupees(dish.compareAt!)}</span> : null}
          <Badge variant="secondary">{t("{percent}% off", { percent: off })}</Badge>
        </>
      ) : null}
    </p>
  )
}

/**
 * The dish card, built like the motors listing card: a 4:3 photo with chips and a heart over it, a title and price
 * row, a strip of chips, and a footer. Portions are chips you can tap to choose; Add sits in the footer.
 */
export function DishCard({ dish, canOrder }: { dish: StoreDish; canOrder: boolean }) {
  const t = useT()
  const { diet, business, visits } = useStoreTerms()
  const itemIcon = useItemIcon()
  const minutes = dish.details.durationMinutes
  // A shop sells packed goods: "In stock" and a parcel, not a restaurant's "Freshly made" and cutlery.
  const shop = business === "shop"
  const [portion, setPortion] = useState(dish.portions[0]?.label ?? "")
  const chosen = dish.portions.find((p) => p.label === portion) ?? dish.portions[0]
  const off = offerPercent(dish)
  const unit = chosen?.price ?? dish.price

  return (
    <Card className={cn("group h-full gap-0 rounded-[16px] border border-border py-0 shadow-none transition-all duration-300 hover:-translate-y-1 hover:shadow-xl", !dish.isAvailable && "opacity-75")}>
      <div className="relative aspect-4/3 w-full overflow-hidden bg-muted">
        <DishTrigger id={dish.id} aria-label={t("View {name}", { name: dish.name })} className="block size-full text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
          {dish.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dish.imageUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <HugeiconsIcon icon={itemIcon} strokeWidth={1.5} className="size-10" />
            </div>
          )}
        </DishTrigger>
        <div className="absolute top-3 left-3 flex items-center gap-2">
          {dish.categoryName ? <Badge className="bg-background/90 text-foreground shadow-sm backdrop-blur-sm">{dish.categoryName}</Badge> : null}
          {!dish.isAvailable ? <Badge variant="secondary">{t("Sold out")}</Badge> : off !== null ? <Badge className="bg-primary text-primary-foreground">{t("{percent}% off", { percent: off })}</Badge> : dish.isFeatured ? <Badge className="bg-primary text-primary-foreground">{t("Bestseller")}</Badge> : null}
        </div>
        <FavouriteButton dishId={dish.id} name={dish.name} className="absolute top-3 right-3 shadow-sm backdrop-blur-sm" />
      </div>

      <DishTrigger id={dish.id} className="flex flex-1 flex-col gap-4 p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold tracking-tight">{dish.name}</h3>
            <p className="mt-1 truncate text-sm text-muted-foreground">{dish.description || (diet && !shop ? t(dish.isVeg ? msg("Vegetarian") : msg("Non-vegetarian")) : "")}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-lg font-semibold tracking-tight">{formatRupees(unit)}</p>
            {off !== null && dish.portions.length === 0 ? (
              <p className="mt-0.5 text-xs text-muted-foreground line-through">{formatRupees(dish.compareAt!)}</p>
            ) : dish.portions.length > 1 ? (
              <p className="mt-0.5 text-xs text-muted-foreground">{chosen?.label}</p>
            ) : null}
          </div>
        </div>
      </DishTrigger>

      <ul className={cn("mx-4 flex flex-wrap gap-2 border-y border-border/60 py-3", visits && dish.portions.length < 2 && "py-0")}>
        {diet ? (
          <li className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            {t(dish.isVeg ? msg("Veg") : msg("Non-veg"))}
          </li>
        ) : null}
        {dish.portions.length > 1
          ? dish.portions.map((p) => (
              <li key={p.label}>
                <button
                  type="button"
                  aria-pressed={p.label === chosen?.label}
                  onClick={() => setPortion(p.label)}
                  className={cn("flex items-center rounded-full px-2.5 py-1.5 text-xs transition-colors", p.label === chosen?.label ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70")}
                >
                  {p.label} · {formatRupees(p.price)}
                </button>
              </li>
            ))
          : null}
      </ul>

      <div className="flex items-center justify-between gap-3 p-4">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <HugeiconsIcon icon={dish.isFeatured ? Medal01Icon : visits ? Clock01Icon : shop ? Package01Icon : Restaurant01Icon} strokeWidth={2} className="size-4 shrink-0 text-primary" />
          <span className="truncate">{visits ? (dish.isAvailable ? (minutes ? durationLabel(minutes) : t("At your place")) : t("Not available right now")) : t(!dish.isAvailable ? msg("Sold out right now") : dish.isFeatured ? (shop ? msg("Bestseller") : msg("Guest favourite")) : shop ? msg("In stock") : msg("Freshly made"))}</span>
        </span>
        {canOrder ? (
          <AddControl dish={dish} portion={chosen?.label ?? null} price={unit} size="md" className="shrink-0" />
        ) : (
          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4 shrink-0 text-muted-foreground" />
        )}
      </div>
    </Card>
  )
}

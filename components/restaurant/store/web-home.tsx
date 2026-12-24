"use client"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import Link from "next/link"
import { Fragment } from "react"

import { CategoryIcon } from "@/components/restaurant/category-icon"
import { type CreatorPages, CreatorLinks } from "@/components/restaurant/store/creator-links"
import { DishTile } from "@/components/restaurant/store/dish-tile"
import { FilterBar, useDishFilters } from "@/components/restaurant/store/filter-bar"
import { useWebStrip } from "@/components/restaurant/store/web-header"
import { ServiceSection } from "@/components/restaurant/store/service-card"
import { PromoBanner } from "@/components/restaurant/store/promo-banners"
import { PRODUCT_SLOT, ScrollRow } from "@/components/restaurant/store/scroll-row"
import { StoreTabs } from "@/components/restaurant/store/store-tabs"
import type { StoreBanner } from "@/lib/restaurant/banners"
import { type HomeSectionId, type Homepage, bannersFirst, rowProducts } from "@/lib/restaurant/homepage"
import { type StoreCategory, type StoreDish, offerPercent } from "@/lib/restaurant/storefront"
import { cn } from "@/lib/utils"
import { RequestPrompt } from "@/components/restaurant/store/request-prompt"
import { useStoreTerms } from "@/components/restaurant/store/terms-context"
import { TablesFree } from "@/components/tables/tables-free"

type Props = {
  dishes: StoreDish[]
  categories: StoreCategory[]
  couponHint: string | null
  canOrder: boolean
  banners: StoreBanner[]
  layout: Homepage
  /** An influencer's pages and follower counts. */
  creator?: CreatorPages | null
}


/**
 * The desktop home: one top bar (brand, Delivery / Pickup, location, search, sign in, cart), then category circles, promo banners and
 * rows of dish tiles with arrows, then the categories. It is the wide version of the phone home screen and
 * uses the same tiles, banners and categories.
 */
export function StoreWebHome({ dishes, categories, couponHint, canOrder, banners, layout, creator = null }: Props) {
  const t = useT()
  const terms = useStoreTerms()
  const strip = useWebStrip()

  const filters = useDishFilters(dishes)
  const { shown, anyFilter, clear } = filters

  const picks = shown.filter((d) => d.isFeatured)
  const gems = rowProducts(layout.picks.productIds, dishes, shown, (picks.length ? picks : shown).slice(0, 12))
  const onOffer = rowProducts(layout.offers.productIds, dishes, shown, shown.filter((d) => offerPercent(d) !== null).slice(0, 12))
  const circles = categories.filter((c) => !layout.hiddenCategoryIds.includes(c.id))
  // A full-width banner that opens the page sits right under the delivery strip, with no gap above it.
  const flush = layout.bannerSize === "large" && bannersFirst(layout, terms.tableBookings, creator)
  const blocks: Record<HomeSectionId, React.ReactNode> = {
    banners: (
      <>
        {banners.length === 0 ? null : layout.bannerSize === "small" ? (
          <ScrollRow className="mt-4" dots={banners.length}>
            {banners.map((b, i) => (
              <li key={b.id} className={cn("shrink-0 snap-start", banners.length === 1 ? "w-full" : "w-[26rem]")}>
                <PromoBanner banner={b} look={i} className="h-44" />
              </li>
            ))}
          </ScrollRow>
        ) : (
          // One banner at a time: as wide as the content (medium), or across the whole screen (large), kept short either way.
          <ScrollRow className={cn(flush ? "-mt-2" : "mt-4", layout.bannerSize === "large" && "relative left-1/2 w-screen -translate-x-1/2")} listClassName={cn("snap-x snap-mandatory", layout.bannerSize === "large" && "gap-0 px-0 scroll-px-0")} dots={banners.length}>
            {banners.map((b, i) => (
              <li key={b.id} className="w-full shrink-0 snap-start">
                <PromoBanner banner={b} look={i} size={layout.bannerSize} className={layout.bannerSize === "large" ? cn("h-[clamp(20rem,32vw,30rem)] rounded-none border-x-0", flush && "border-t-0") : "h-64"} />
              </li>
            ))}
          </ScrollRow>
        )}
      </>
    ),
    categories: (
      <>
        {circles.length > 0 ? (
          <ScrollRow className="mt-6" listClassName="gap-3">
            {circles.map((c) => {
              return (
                <li key={c.id} className="shrink-0 snap-start">
                  <Link href={`/category/${c.slug}`} className="flex w-24 flex-col items-center gap-2 text-center">
                    <CategoryIcon name={c.name} className="size-20 rounded-full" iconClassName="size-9" />
                    <span className="w-full truncate text-sm">{c.name}</span>
                  </Link>
                </li>
              )
            })}
          </ScrollRow>
        ) : null}
      </>
    ),
    picks:
      shown.length > 0 && gems.length > 0 ? terms.cards === "service" ? (
        <ServiceSection className="mt-10" title={layout.picks.title || t(picks.length ? terms.picksTitle : msg("Popular Now"))} dishes={gems} canOrder={canOrder} />
      ) : (
        <ScrollRow className="mt-10" title={layout.picks.title || t(picks.length ? terms.picksTitle : msg("Popular Now"))}>
          {gems.map((d) => (
            <li key={d.id} className={PRODUCT_SLOT}>
              <DishTile dish={d} canOrder={canOrder} size="lg" />
            </li>
          ))}
        </ScrollRow>
      ) : null,
    offers:
      onOffer.length > 0 ? terms.cards === "service" ? (
        <ServiceSection className="mt-10" title={layout.offers.title || t("Offers for You")} subtitle={layout.offers.subtitle || (couponHint ?? t("Fresh deals on {items} you will love", { items: t(terms.items) }))} dishes={onOffer} canOrder={canOrder} />
      ) : (
        <ScrollRow className="mt-10" title={layout.offers.title || t("Offers for You")} subtitle={layout.offers.subtitle || (couponHint ?? t("Fresh deals on {items} you will love", { items: t(terms.items) }))}>
          {onOffer.map((d) => (
            <li key={d.id} className={PRODUCT_SLOT}>
              <DishTile dish={d} canOrder={canOrder} badge size="lg" />
            </li>
          ))}
        </ScrollRow>
      ) : null,
    // A fragment, so the filter strip can still pin while the page scrolls.
    catalogue: (
      <>
        {dishes.length > 0 && shown.length === 0 ? (
          <p className="mx-4 mt-10 rounded-2xl border bg-card p-10 text-center text-muted-foreground">
            No {terms.items} match these filters.
            {anyFilter ? (
              <button type="button" onClick={clear} className="mx-auto mt-3 block font-medium text-primary">
                Clear filters
              </button>
            ) : null}
          </p>
        ) : null}
        {dishes.length > 0 ? <FilterBar filters={filters} className="top-[var(--head-h,5rem)]" /> : null}
        <StoreTabs dishes={shown} categories={categories} canOrder={canOrder} underBar />
      </>
    ),
  }

  return (
    <main className={cn("hidden md:block", strip ? "[--head-h:7.5rem]" : "[--head-h:5rem]")}>
      {/* Clips sideways only, so a full-width banner never adds a sideways scroll; sticky bars still work. */}
      <div className="relative z-10 overflow-x-clip bg-store pt-2 pb-24">
      <div className="mx-auto max-w-7xl">
        {dishes.length === 0 ? (
          <p className="mx-4 mt-10 rounded-2xl border bg-card p-10 text-center text-muted-foreground">{t("Our {catalogue} is coming soon. Please check back shortly.", { catalogue: t(terms.catalogue).toLowerCase() })}</p>
        ) : null}
        {terms.tableBookings ? <TablesFree link className="mx-4 mt-6 w-fit min-w-80" /> : null}
        <CreatorLinks pages={creator} className="mx-4 mt-6" />
        {layout.sections.map((section) => (section.visible ? <Fragment key={section.id}>{blocks[section.id]}</Fragment> : null))}
        <RequestPrompt className="mx-4 mt-10" />
      </div>
      </div>
    </main>
  )
}

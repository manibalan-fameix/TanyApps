import { siteUrl } from "@/lib/tenant/domains"
import { canIndex, jsonLd, pilotEnabled } from "@/lib/seo/policy"
import { retailProduct } from "@/lib/seo/product"
import { notFound } from "next/navigation"
import { z } from "zod"

import { DishDetails } from "@/components/restaurant/store/dish-details"
import { type FashionLink, FashionDetails } from "@/components/restaurant/store/fashion-details"
import { readFashion } from "@/lib/restaurant/fashion"
import { tryOnConfigured } from "@/lib/restaurant/try-on"
import type { StoreDish } from "@/lib/restaurant/storefront"
import { enabledFulfilments } from "@/lib/restaurant/settings"
import { themeToCssVars } from "@/lib/theme/tokens"
import { storeTerms } from "@/lib/verticals/terms"
import { formatRupees } from "@/lib/restaurant/menu"
import { restaurantPage } from "@/lib/restaurant/page-data"
import { linkPreview } from "@/lib/share/preview"

export async function generateMetadata({ params }: { params: Promise<{ dealer: string; id: string }> }) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return {}
  const { dealer, store } = await restaurantPage(params)
  const dish = store.dishes.find((d) => d.id === id)
  if (!dish) return {}
  if (pilotEnabled(dealer)) {
    const url = await siteUrl(dealer.slug, `/dish/${id}`)
    const {title,description,data} = retailProduct(dish,dealer.displayName,dealer.publicLocation,url,store.canOrder)
    return {title:{absolute:title}, description, alternates:{canonical:url}, robots:{index:canIndex()}, openGraph:{title,description,url,images:data.image ? [data.image] : []}}
  }
  const price = formatRupees(dish.portions.length ? Math.min(...dish.portions.map((p) => p.price)) : dish.price)
  const description = [price, dish.description].filter(Boolean).join(" · ")
  return { title: dish.name, description, ...linkPreview(dealer.slug, { title: dish.name, description, siteName: dealer.displayName, image: dish.imageUrl ?? dealer.logoUrl }) }
}

export default async function DishPage({ params }: { params: Promise<{ dealer: string; id: string }> }) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const { dealer, store } = await restaurantPage(params)
  const dish = store.dishes.find((d) => d.id === id)
  if (!dish) notFound()
  const product = pilotEnabled(dealer) ? retailProduct(dish, dealer.displayName, dealer.publicLocation, await siteUrl(dealer.slug, `/dish/${id}`), store.canOrder) : null
  const category = store.categories.find((c) => c.id === dish.categoryId) ?? null
  const seo = product && <><script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(product.data)}} /><p>{[dealer.displayName,dealer.city].filter(Boolean).join(" · ")}</p></>
  if (storeTerms(dealer.industry, dealer.businessType).fashion) {
    const link = (d: StoreDish): FashionLink => ({ id: d.id, name: d.name, imageUrl: d.imageUrl, price: d.portions.length ? Math.min(...d.portions.map((p) => p.price)) : d.price, compareAt: d.compareAt, colour: readFashion(d.details.fashion).colour })
    // Pieces with the same style code are the other colours of this one; similar pieces are the rest of its category.
    const style = readFashion(dish.details.fashion).styleCode.toLowerCase()
    const sameStyle = (d: StoreDish) => style !== "" && readFashion(d.details.fashion).styleCode.toLowerCase() === style
    const colours = style ? store.dishes.filter(sameStyle) : []
    const similar = store.dishes.filter((d) => d.id !== dish.id && !sameStyle(d) && d.isAvailable && d.categoryId === dish.categoryId).slice(0, 10)
    const ways = enabledFulfilments(store.settings)
    return (
      <main className="mx-auto max-w-7xl px-4 py-5 sm:py-8">
        {seo}
        <FashionDetails
          key={dish.id}
          dish={dish}
          canOrder={store.canOrder}
          category={category}
          colours={colours.map(link)}
          similar={similar.map(link)}
          perks={{ delivery: ways.includes("delivery"), pickup: ways.includes("pickup"), cod: store.settings.acceptCod, radiusKm: store.serviceArea?.radiusKm ?? null, freeDeliveryAbove: store.settings.freeDeliveryAbove }}
          tryOn={tryOnConfigured() && readFashion(dish.details.fashion).tryOn !== "" && dish.imageUrl !== null}
          themeVars={themeToCssVars(dealer.theme) as React.CSSProperties}
        />
      </main>
    )
  }
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {seo}
      <DishDetails dish={dish} canOrder={store.canOrder} category={category} />
    </main>
  )
}

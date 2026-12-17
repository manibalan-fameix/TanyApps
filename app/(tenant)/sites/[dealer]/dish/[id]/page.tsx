import { siteUrl } from "@/lib/tenant/domains"
import { canIndex, jsonLd, pilotEnabled } from "@/lib/seo/policy"
import { retailProduct } from "@/lib/seo/product"
import { notFound } from "next/navigation"
import { z } from "zod"

import { DishDetails } from "@/components/restaurant/store/dish-details"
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
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {product && <><script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(product.data)}} /><p>{[dealer.displayName,dealer.city].filter(Boolean).join(" · ")}</p></>}
      <DishDetails dish={dish} canOrder={store.canOrder} category={store.categories.find((c) => c.id === dish.categoryId) ?? null} />
    </main>
  )
}

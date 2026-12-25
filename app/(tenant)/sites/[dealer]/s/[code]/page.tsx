import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"
import { eq } from "drizzle-orm"

import { DishCard } from "@/components/restaurant/store/dish-card"
import { DISH_GRID } from "@/components/restaurant/store/ui"
import { CampaignBeacon } from "@/components/share/campaign-beacon"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { campaigns } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { loadStorefront } from "@/lib/restaurant/storefront-data"
import { CAMPAIGN_CODE_RE, readContent } from "@/lib/share/campaign"
import { loadShareCatalog } from "@/lib/share/catalog"
import { isMissingTable } from "@/lib/share/missing-tables"
import { linkPreview } from "@/lib/share/preview"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { cn } from "@/lib/utils"
import { isOrderIndustry } from "@/lib/verticals"

type Params = Promise<{ dealer: string; code: string }>

const load = cache(async (slug: string, code: string) => {
  const dealer = await getPublicDealer(slug)
  if (!dealer) notFound()
  if (!CAMPAIGN_CODE_RE.test(code)) redirect("/")
  const [row] = await scopedDb(dealer.id)
    .campaigns.select(eq(campaigns.code, code), { limit: 1 })
    .then(
      (rows) => rows,
      (error) => {
        if (isMissingTable(error)) return []
        throw error
      },
    )
  // A deleted campaign's old posts still lead somewhere useful.
  if (!row) redirect("/")
  const content = readContent(row.content, row.name)
  const catalog = await loadShareCatalog(dealer)
  // Only what is still on sale, in the order the owner chose.
  const items = content.itemIds.map((id) => catalog.items.find((i) => i.id === id)).filter((i) => i !== undefined)
  const offer = catalog.offers.find((o) => o.code === content.couponCode) ?? null
  return { dealer, content, catalog, items, offer }
})

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { dealer: slug, code } = await params
  const { dealer, content, items, offer } = await load(slug, code)
  const description = content.subline || offer?.text || items.map((i) => i.name).join(", ") || dealer.displayName
  return {
    title: content.headline,
    description,
    robots: { index: false },
    ...linkPreview(dealer.slug, { title: content.headline, description, siteName: dealer.displayName, image: content.photoUrl || items.find((i) => i.imageUrl)?.imageUrl || dealer.logoUrl }),
  }
}

export default async function CampaignPage({ params }: { params: Params }) {
  const { dealer: slug, code } = await params
  const { dealer, content, catalog, items, offer } = await load(slug, code)
  const store = isOrderIndustry(dealer.industry) ? await loadStorefront(dealer) : null
  const dishes = store ? items.map((i) => store.dishes.find((d) => d.id === i.id)).filter((d) => d !== undefined) : []
  return (
    <main className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-8 sm:px-6">
      <CampaignBeacon code={code} />
      <header className="grid gap-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{content.headline}</h1>
        {content.subline ? <p className="text-muted-foreground">{content.subline}</p> : null}
      </header>

      {content.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={content.photoUrl} alt="" className="mx-auto max-h-96 w-full max-w-2xl rounded-2xl bg-muted object-cover" />
      ) : null}

      {offer ? (
        <div className="mx-auto w-full max-w-md rounded-2xl border border-dashed border-primary/50 bg-primary/5 p-5 text-center">
          <p className="font-mono text-2xl font-semibold text-primary">{offer.code}</p>
          <p className="mt-1 font-medium">{offer.text}</p>
          <p className="text-sm text-muted-foreground">Enter this code at checkout.</p>
        </div>
      ) : content.couponCode ? (
        <p className="text-center text-muted-foreground">The coupon in this post has ended.</p>
      ) : null}

      {store ? (
        dishes.length > 0 ? (
          <div className={DISH_GRID}>
            {dishes.map((d) => (
              <DishCard key={d.id} dish={d} canOrder={store.canOrder} />
            ))}
          </div>
        ) : null
      ) : items.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <li key={i.id}>
              <Link href={i.path} className="block h-full">
                <Card className="h-full overflow-hidden pt-0">
                  {i.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                  ) : null}
                  <CardHeader className={cn(!i.imageUrl && "pt-6")}>
                    <CardTitle>{i.name}</CardTitle>
                    {i.price ? <CardDescription>{i.price}</CardDescription> : null}
                  </CardHeader>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex justify-center">
        <Link href={store ? "/menu" : catalog.home.path} className={buttonVariants({ size: "lg" })}>
          {catalog.action.en}
        </Link>
      </div>
    </main>
  )
}

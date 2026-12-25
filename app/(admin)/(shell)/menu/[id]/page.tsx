import { changePublication } from "../actions"
import { Button } from "@/components/ui/button"
import { storeTerms } from "@/lib/verticals"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { eq } from "drizzle-orm"
import { notFound } from "next/navigation"
import { asc } from "drizzle-orm"
import { z } from "zod"

import { MenuItemForm } from "@/components/restaurant/menu-item-form"
import { SettingsPage } from "@/components/settings/settings-page"
import { guideSources } from "@/lib/restaurant/service-guide"
import { menuCategories, menuItems } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"

export const metadata = { title: "Edit item" }

export default async function EditDishPage({ params }: { params: Promise<{ id: string }> }) {
  const { dealer, owner } = await requireRestaurant()
  const t = storeTerms(dealer.industry, dealer.businessType)
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const db = scopedDb(dealer.id)
  const [[item], categories, services] = await Promise.all([
    db.menuItems.select(eq(menuItems.id, id), { limit: 1 }),
    db.menuCategories.select(undefined, { orderBy: [asc(menuCategories.sortOrder)] }),
    t.visits ? db.menuItems.select(undefined, { orderBy: [asc(menuItems.name)] }) : [],
  ])
  if (!item) notFound()
  return (
    <SettingsPage title={`Edit ${t.item}`} detail={item.name}>
      <MenuItemForm
        industry={dealer.industry}
        businessType={dealer.businessType}
        itemId={item.id}
        guideSources={guideSources(services.map((s) => ({ id: s.id, name: s.name, guide: s.details?.guide })), item.id)}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        initial={{
          name: item.name,
          description: item.description,
          categoryId: item.categoryId,
          price: item.price,
          compareAtPrice: item.compareAtPrice,
          portions: item.portions,
          imageUrl: item.imageUrl ?? "",
          isVeg: item.isVeg,
          isAvailable: item.isAvailable,
          isFeatured: item.isFeatured,
          ...(item.details?.durationMinutes ? { durationMinutes: item.details.durationMinutes } : {}),
          photos: item.details?.photos ?? [],
          guide: item.details?.guide,
          fashion: item.details?.fashion,
          rental: item.details?.rental ?? null,
          advance: item.details?.advance ?? null,
        }}
      />
      {owner && dealer.seoEnrolled && <form action={changePublication.bind(null,id,!item.published)}>
        <Button type="submit" variant="outline">{item.published ? "Withdraw from storefront" : "Restore to storefront"}</Button>
      </form>}
    </SettingsPage>
  )
}

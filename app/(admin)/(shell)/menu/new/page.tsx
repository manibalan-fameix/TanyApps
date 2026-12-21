import { pageName } from "@/lib/verticals/terms"
import { storeTerms } from "@/lib/verticals"
import { asc } from "drizzle-orm"

import { MenuItemForm } from "@/components/restaurant/menu-item-form"
import { SettingsPage } from "@/components/settings/settings-page"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { guideSources } from "@/lib/restaurant/service-guide"
import { menuCategories, menuItems } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"

export const metadata = { title: "Add an item" }

export default async function NewDishPage() {
  const { dealer } = await requireRestaurant()
  const t = storeTerms(dealer.industry, dealer.businessType)
  const db = scopedDb(dealer.id)
  const [categories, services] = await Promise.all([
    db.menuCategories.select(undefined, { orderBy: [asc(menuCategories.sortOrder)] }),
    t.visits ? db.menuItems.select(undefined, { orderBy: [asc(menuItems.name)] }) : [],
  ])
  return (
    <SettingsPage title={`Add ${t.item === "dish" ? "a dish" : `a ${t.item}`}`} description={`It shows on your ${pageName(dealer.industry)} page as soon as you save.`}>
      <MenuItemForm industry={dealer.industry} businessType={dealer.businessType} categories={categories.map((c) => ({ id: c.id, name: c.name }))} guideSources={guideSources(services.map((s) => ({ id: s.id, name: s.name, guide: s.details?.guide })))} />
    </SettingsPage>
  )
}

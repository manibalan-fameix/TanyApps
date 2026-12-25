import { asc } from "drizzle-orm"

import { ReturnSettingsForm } from "@/components/returns/settings-form"
import { SettingsPage } from "@/components/settings/settings-page"
import { menuCategories } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { REASONS, readReturnSettings, reasonsFor } from "@/lib/returns/rules"
import { MANAGER_ONLY } from "@/lib/core/permissions"

export const metadata = { title: "Returns" }
export const dynamic = "force-dynamic"

export default async function ReturnSettingsPage() {
  const { dealer, manages } = await requireRestaurant()
  const categories = await scopedDb(dealer.id).menuCategories.select(undefined, { orderBy: [asc(menuCategories.name)] })
  const settings = readReturnSettings(dealer.profile)
  return (
    <SettingsPage title="Returns" description="Choose what customers can report, and how long they have." note={manages ? undefined : MANAGER_ONLY}>
      <ReturnSettingsForm
        initial={settings}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        reasons={reasonsFor(dealer.industry, { ...settings, reasons: [...REASONS] })}
        industry={dealer.industry}
        disabled={!manages}
      />
    </SettingsPage>
  )
}

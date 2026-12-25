import Link from "next/link"

import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { SettingsPage } from "@/components/settings/settings-page"
import { AddTablesButton, DiningTablesGrid } from "@/components/tables/dining-tables"
import { TableRulesForm } from "@/components/tables/table-rules-form"
import { requireIndustry } from "@/lib/core/guards"
import { summariseHours } from "@/lib/hours"
import { readOrderSettings } from "@/lib/restaurant/settings"
import { byArea, seatsIn } from "@/lib/tables/plan"
import { listTables } from "@/lib/tables/store"
import { MANAGER_ONLY } from "@/lib/core/permissions"

export const metadata = { title: "Tables and rules" }
export const dynamic = "force-dynamic"

export default async function DiningTablesPage() {
  const { dealer, manages } = await requireIndustry("restaurants")
  const tables = byArea(await listTables(dealer.id)).flatMap((a) => a.tables)
  const hours = summariseHours(dealer.businessHours)
  const areas = [...new Set(tables.map((t) => t.area))]
  return (
    <div className="flex w-full flex-col gap-8">
      <div className="flex flex-col gap-6">
        <PageHeader title="Tables" description={tables.length ? `${tables.length} ${tables.length === 1 ? "table" : "tables"}, ${seatsIn(tables)} seats. Guests see them in this order.` : "The tables guests can pick on your site."}>
          {manages ? <AddTablesButton areas={areas} count={tables.length} /> : null}
        </PageHeader>
        {tables.length === 0 ? (
          <EmptyState title="No tables yet" body="Add your tables, area by area. You can add several of the same size at once." />
        ) : (
          <DiningTablesGrid owner={manages} rows={tables.map((t) => ({ id: t.id, name: t.name, area: t.area, seats: t.seats, online: t.isActive ? "yes" : "no" }))} />
        )}
      </div>
      <SettingsPage title="Booking rules" description="When guests can book, and for how long they keep the table." note={manages ? undefined : MANAGER_ONLY}>
        <p className="text-sm">{hours ? `Opening hours: ${hours}. ` : "You have not set your opening hours, so guests see no times yet. "}<Link href="/settings/hours" className="underline">{hours ? "Change" : "Set them"}</Link></p>
        <TableRulesForm initial={readOrderSettings(dealer.orderSettings).tables} disabled={!manages} />
      </SettingsPage>
    </div>
  )
}

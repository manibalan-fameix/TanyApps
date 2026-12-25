import { desc, inArray } from "drizzle-orm"
import { notFound } from "next/navigation"

import { EmptyState, PageHeader } from "@/components/admin/page-header"
import { PushOffer } from "@/components/app/push-alerts"
import { type LeadRow, LeadsGrid } from "@/components/leads/leads-grid"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { getDealerContext } from "@/lib/auth/context"
import { copy } from "@/lib/copy"
import { tryDecrypt } from "@/lib/crypto"
import { normalizePhone } from "@/lib/crypto/blind-index"
import { cars, leads } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { getVariantsByIds } from "@/lib/variants/repo"

export const metadata = { title: "Leads" }
export const dynamic = "force-dynamic"

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || !ctx.dealerInDb) {
    return (
      <Alert className="max-w-lg">
        <AlertDescription>{copy.admin.dashboard.noDealerBody}</AlertDescription>
      </Alert>
    )
  }
  const { dealer } = ctx
  if (dealer.industry !== "motors") notFound()

  const { lead: opened } = await searchParams
  const db = scopedDb(dealer.id)
  const all = await db.leads.select(undefined, { orderBy: [desc(leads.createdAt)], limit: 500 })
  const carIds = [...new Set(all.map((l) => l.carId))]
  const carRows = carIds.length ? await db.cars.select(inArray(cars.id, carIds)) : []
  const variantIds = [...new Set(carRows.flatMap((c) => c.variantId ?? []))]
  const variants = new Map((variantIds.length ? await getVariantsByIds(variantIds) : []).map((v) => [v.id, `${v.make} ${v.model}`]))
  const carTitle = new Map(carRows.map((c) => [c.id, [c.year, c.variantId ? variants.get(c.variantId) : null].filter(Boolean).join(" ") || "Untitled car"]))

  const rows: LeadRow[] = all.map((l) => {
    const phone = tryDecrypt(l.phone, dealer.id)
    return {
      id: l.id,
      name: l.name,
      phone: phone ? (normalizePhone(phone) ?? phone) : null,
      carId: l.carId,
      car: carTitle.get(l.carId) ?? "A car",
      message: l.message,
      source: l.source,
      status: l.status,
      preferredAt: l.preferredAt?.toISOString() ?? null,
      createdAt: l.createdAt.toISOString(),
    }
  })

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Leads" description="People interested in your cars, newest first. Call or message them from here, and keep the status up to date so nobody is forgotten." />
      <PushOffer shopId={dealer.id} noun="lead" />
      {rows.length === 0 ? <EmptyState title="No leads yet" body="When someone asks for a test drive, asks about a car or pays a booking amount on your page, their name and number appear here." /> : <LeadsGrid rows={rows} shop={dealer.displayName} openLead={opened} />}
    </div>
  )
}

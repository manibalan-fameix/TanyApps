import { desc, inArray } from "drizzle-orm"

import { type CampaignRow, CampaignsHome } from "@/components/share/campaigns-home"
import { requireIndustry } from "@/lib/core/guards"
import { campaigns, orders } from "@/lib/db/schema"
import { type ScopedDb, scopedDb } from "@/lib/db/scoped"
import { campaignPath, noResults, readContent, summariseCampaigns } from "@/lib/share/campaign"
import { loadShareCatalog } from "@/lib/share/catalog"
import { isMissingTable } from "@/lib/share/missing-tables"
import { getDealerBySlug } from "@/lib/tenant/dealer"
import { siteUrl } from "@/lib/tenant/domains"
import { INDUSTRY_KEYS, isOrderIndustry } from "@/lib/verticals"
import { notFound } from "next/navigation"

export const metadata = { title: "Share & promote" }
export const dynamic = "force-dynamic"

const SOURCE_LABEL = { whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", google: "Google", direct: "QR or direct", other: "Other" } as const

/** The saved campaigns with their visits and the orders credited to them. */
async function loadCampaigns(db: ScopedDb, countsOrders: boolean) {
  const [all, visits, links] = await Promise.all([db.campaigns.select(undefined, { orderBy: [desc(campaigns.createdAt)] }), db.campaignVisits.select(), countsOrders ? db.campaignOrders.select() : Promise.resolve([])])
  const campaignOf = new Map(links.map((l) => [l.orderCode, l.campaignId]))
  const placed = campaignOf.size ? await db.orders.select(inArray(orders.code, [...campaignOf.keys()])) : []
  return { all, visits, credited: placed.map((o) => ({ campaignId: campaignOf.get(o.code) ?? null, status: o.status, total: o.total })) }
}

export default async function CampaignsPage() {
  const session = await requireIndustry(INDUSTRY_KEYS)
  const dealer = await getDealerBySlug(session.dealer.slug)
  if (!dealer) notFound()
  const db = scopedDb(dealer.id)
  const countsOrders = isOrderIndustry(dealer.industry)
  const [saved, catalog, site] = await Promise.all([
    loadCampaigns(db, countsOrders).catch((error) => {
      if (isMissingTable(error)) return null
      throw error
    }),
    loadShareCatalog(dealer),
    siteUrl(dealer.slug),
  ])
  const { all, visits, credited } = saved ?? { all: [], visits: [], credited: [] }
  const results = summariseCampaigns(visits, credited)
  const base = site.replace(/\/$/, "")
  const rows: CampaignRow[] = all.map((c) => {
    const r = results.get(c.id) ?? noResults()
    return {
      id: c.id,
      url: `${base}${campaignPath(c.code)}`,
      content: readContent(c.content, c.name),
      name: c.name,
      visits: r.visits,
      channels: Object.entries(r.bySource)
        .sort((a, b) => b[1] - a[1])
        .map(([source, n]) => `${SOURCE_LABEL[source as keyof typeof SOURCE_LABEL]} ${n}`)
        .join(" · "),
      orders: r.orders,
      sales: r.revenue,
      updatedAt: c.updatedAt.toISOString(),
    }
  })
  return (
    <CampaignsHome
      rows={rows}
      catalog={catalog}
      countsOrders={countsOrders}
      owner={session.owner}
      ready={saved !== null}
      business={{ name: dealer.displayName, logoUrl: dealer.logoUrl, brand: { primary: dealer.theme.primary, onPrimary: dealer.theme.primaryForeground }, siteUrl: site }}
    />
  )
}

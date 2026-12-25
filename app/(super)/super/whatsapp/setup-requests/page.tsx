import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState } from "@/components/restaurant/page-header"
import { ProductLink, TeamPage, viewProduct } from "@/components/super/whatsapp/team-page"
import { fmtDateTime, num } from "@/lib/super/format"
import { loadWhatsAppTotals } from "@/lib/super/whatsapp-totals"
import { TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { sumRows } from "@/lib/tany-whatsapp/totals"

export const metadata = { title: "Setup requests" }
export const dynamic = "force-dynamic"

export default async function SetupRequestsPage() {
  return (
    <TeamPage title="Setup requests" description="Requests for a new WhatsApp number, counted by product." result={await loadWhatsAppTotals()}>
      {(data) => {
        const groups = TEAM_PRODUCTS.map((p) => ({ id: p.id, rows: data.rows.filter((r) => r.product === p.id && r.setupNew > 0) })).filter((g) => g.rows.length)
        if (!groups.length) return <EmptyState title="No setup requests" body="Requests for a new WhatsApp number appear here." />
        return (
          <SimpleTable
            searchPlaceholder="Search products..."
            columns={[{ title: "Product" }, { title: "Requests", align: "right" as const }, { title: "Connected", align: "right" as const }, { title: "Latest update" }, { title: "" }]}
            rows={groups.map((g) => {
              const t = sumRows(g.rows)
              return { id: g.id, cells: [<ProductLink key="p" id={g.id} />, num(t.setupNew), num(t.connected), fmtDateTime(t.lastSetupUpdate), <span key="a">{viewProduct(g.id)}</span>] }
            })}
          />
        )
      }}
    </TeamPage>
  )
}

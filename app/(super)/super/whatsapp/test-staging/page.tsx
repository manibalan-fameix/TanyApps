import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState } from "@/components/restaurant/page-header"
import { ProductLink, TeamPage, viewProduct } from "@/components/super/whatsapp/team-page"
import { fmtDateTime, num } from "@/lib/super/format"
import { loadWhatsAppTotals } from "@/lib/super/whatsapp-totals"
import { TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { sumRows } from "@/lib/tany-whatsapp/totals"

export const metadata = { title: "Test & staging" }
export const dynamic = "force-dynamic"

export default async function TestAndStagingPage() {
  return (
    <TeamPage title="Test & staging" description="Test, demo and migration set-ups, counted by product. They're left out of other totals." result={await loadWhatsAppTotals()}>
      {(data) => {
        const groups = TEAM_PRODUCTS.map((p) => ({ id: p.id, rows: data.rows.filter((r) => r.product === p.id && r.kind !== "live") })).filter((g) => g.rows.length)
        if (!groups.length) return <EmptyState title="No test or staging set-ups" body="Test, demo and migration set-ups are counted here." />
        return (
          <SimpleTable
            searchPlaceholder="Search products..."
            columns={[{ title: "Product" }, { title: "Test", align: "right" as const }, { title: "Demo", align: "right" as const }, { title: "Migration", align: "right" as const }, { title: "On WhatsApp", align: "right" as const }, { title: "Last activity" }, { title: "" }]}
            rows={groups.map((g) => {
              const t = sumRows(g.rows)
              return { id: g.id, cells: [<ProductLink key="p" id={g.id} />, ...(["test", "demo", "migration"] as const).map((kind) => num(sumRows(g.rows.filter((r) => r.kind === kind)).businesses)), num(t.connected), fmtDateTime(t.lastActivity), <span key="a">{viewProduct(g.id)}</span>] }
            })}
          />
        )
      }}
    </TeamPage>
  )
}

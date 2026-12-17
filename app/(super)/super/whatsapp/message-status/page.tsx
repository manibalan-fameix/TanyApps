import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState } from "@/components/restaurant/page-header"
import { ProductLink, TeamPage, viewProduct } from "@/components/super/whatsapp/team-page"
import { num } from "@/lib/super/format"
import { loadWhatsAppTotals } from "@/lib/super/whatsapp-totals"
import { TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { sumRows } from "@/lib/tany-whatsapp/totals"

export const metadata = { title: "Message status" }
export const dynamic = "force-dynamic"

export default async function MessageStatusPage() {
  return (
    <TeamPage title="Message status" description="Delivery results for the last 7 days, added up by product." result={await loadWhatsAppTotals()}>
      {(data) => {
        const groups = TEAM_PRODUCTS.map((p) => ({ id: p.id, rows: data.rows.filter((r) => r.product === p.id && r.kind === "live") })).filter((g) => g.rows.length)
        if (!groups.length) return <EmptyState title="No messages yet" body="Delivery totals appear here once messages are sent." />
        return (
          <SimpleTable
            searchPlaceholder="Search products..."
            columns={[{ title: "Product" }, { title: "Incoming", align: "right" as const }, { title: "Sent", align: "right" as const }, { title: "Delivered", align: "right" as const }, { title: "Read", align: "right" as const }, { title: "Failed", align: "right" as const }, { title: "Pending", align: "right" as const }, { title: "No status", align: "right" as const }, { title: "" }]}
            rows={groups.map((g) => {
              const t = sumRows(g.rows)
              return { id: g.id, cells: [<ProductLink key="p" id={g.id} />, ...[t.incoming7d, t.sent7d, t.delivered7d, t.read7d, t.failed7d, t.pending7d, t.unknown7d].map(num), <span key="a">{viewProduct(g.id)}</span>] }
            })}
          />
        )
      }}
    </TeamPage>
  )
}

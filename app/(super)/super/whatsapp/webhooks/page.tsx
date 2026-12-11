import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState } from "@/components/restaurant/page-header"
import { ProductLink, TeamPage, viewProduct } from "@/components/super/whatsapp/team-page"
import { fmtDateTime, num } from "@/lib/super/format"
import { loadWhatsAppTotals } from "@/lib/super/whatsapp-totals"
import { TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { sumRows } from "@/lib/tany-whatsapp/totals"

export const metadata = { title: "Webhook health" }
export const dynamic = "force-dynamic"

export default async function WebhookHealthPage() {
  return (
    <TeamPage title="Webhook health" description="The updates WhatsApp sends to Tanyverse, and any that couldn't be processed or weren't handled, by product." result={await loadWhatsAppTotals()}>
      {(data) => {
        const groups = TEAM_PRODUCTS.map((p) => ({ id: p.id, rows: data.rows.filter((r) => r.product === p.id && r.kind === "live") })).filter((g) => g.rows.length)
        if (!groups.length) return <EmptyState title="No updates yet" body="WhatsApp updates appear here once messages flow." />
        return (
          <SimpleTable
            searchPlaceholder="Search products..."
            columns={[{ title: "Product" }, { title: "Last received" }, { title: "24 hours", align: "right" as const }, { title: "7 days", align: "right" as const }, { title: "Failed", align: "right" as const }, { title: "Waiting", align: "right" as const }, { title: "Not handled", align: "right" as const }, { title: "" }]}
            rows={groups.map((g) => {
              const t = sumRows(g.rows)
              return { id: g.id, cells: [<ProductLink key="p" id={g.id} />, fmtDateTime(t.lastWebhookAt), ...[t.webhooks24h, t.webhooks7d, t.webhookFailed7d, t.webhookPending7d, t.webhookSkipped7d].map(num), <span key="a">{viewProduct(g.id)}</span>] }
            })}
          />
        )
      }}
    </TeamPage>
  )
}

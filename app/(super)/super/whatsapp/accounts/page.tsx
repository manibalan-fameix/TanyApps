import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState } from "@/components/restaurant/page-header"
import { ProductLink, TeamPage, viewProduct } from "@/components/super/whatsapp/team-page"
import { num } from "@/lib/super/format"
import { loadWhatsAppTotals } from "@/lib/super/whatsapp-totals"
import { TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { CONNECTION_STATES, countState } from "@/lib/tany-whatsapp/totals"

export const metadata = { title: "WhatsApp accounts" }
export const dynamic = "force-dynamic"

export default async function WhatsAppAccountsPage() {
  return (
    <TeamPage title="WhatsApp accounts" description="How many brand WhatsApp accounts are in each connection state, by product." result={await loadWhatsAppTotals()}>
      {(data) => {
        const groups = TEAM_PRODUCTS.map((p) => ({ id: p.id, rows: data.rows.filter((r) => r.product === p.id && r.kind === "live") })).filter((g) => g.rows.length)
        if (!groups.length) return <EmptyState title="No accounts yet" body="Connection counts appear here once brands join." />
        return (
          <SimpleTable
            searchPlaceholder="Search products..."
            columns={[{ title: "Product" }, { title: "Connected", align: "right" as const }, { title: "Unverified", align: "right" as const }, { title: "Disconnected", align: "right" as const }, { title: "Error", align: "right" as const }, { title: "Not connected", align: "right" as const }, { title: "Inactive", align: "right" as const }, { title: "" }]}
            rows={groups.map((g) => {
              return { id: g.id, cells: [<ProductLink key="p" id={g.id} />, ...CONNECTION_STATES.map((state) => num(countState(g.rows, state))), <span key="a">{viewProduct(g.id)}</span>] }
            })}
          />
        )
      }}
    </TeamPage>
  )
}

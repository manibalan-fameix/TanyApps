import { redirect } from "next/navigation"
import { ChartLineData01Icon, ShoppingBag01Icon, Store01Icon, Wallet01Icon } from "@hugeicons/core-free-icons"

import { StatCard } from "@/components/dashboard/stat-card"
import { BranchSalesCharts } from "@/components/restaurant/analytics-charts"
import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { RangeSwitch, parseRange } from "@/components/restaurant/range-switch"
import { combineBranchSales } from "@/lib/dealers/branch-sales"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { dayIst, startOfDayIst } from "@/lib/restaurant/stats"
import { branchSales } from "@/lib/tenant/branch-sales"
import { listBranches } from "@/lib/tenant/branches"

export const metadata = { title: "All branches" }
export const dynamic = "force-dynamic"

const money = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${v.toLocaleString("en-IN")}`)
const signed = (n: number | null) => (n === null ? "No earlier sales" : `${n > 0 ? "+" : ""}${n}%`)
const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })
const DAY = 86_400_000

/** Sales of every branch together. The owner's only: a branch's own team sees that branch under Analytics. */
export default async function BranchAnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { dealer, owner, userId } = await requireRestaurant()
  const branches = owner ? ((await listBranches(userId, dealer)) ?? []) : []
  if (branches.length < 2) redirect("/analytics")

  const days = parseRange((await searchParams).days)
  const today = startOfDayIst(new Date()).getTime()
  const since = new Date(today - (days - 1) * DAY)
  const sales = await branchSales(branches.map((b) => b.id), since, new Date(since.getTime() - days * DAY))
  const { totals, all, daily, series } = combineBranchSales(
    branches.map((b) => ({ id: b.id, name: b.name })),
    sales.days,
    sales.previous,
    Array.from({ length: days }, (_, i) => dayIst(new Date(since.getTime() + i * DAY))),
  )
  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="All branches" description={`Sales of your ${branches.length} branches in the last ${days} days, compared with the ${days} days before. Cancelled orders are left out.`}>
        <RangeSwitch path="/analytics/branches" days={days} />
      </PageHeader>
      {all.orders === 0 ? (
        <EmptyState title="No orders in this period" body="Sales appear here once any of your branches gets an order." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={Wallet01Icon} label="Revenue" value={money(all.revenue)} pill={all.change === null ? undefined : signed(all.change)} />
            <StatCard icon={ShoppingBag01Icon} label="Orders" value={all.orders.toLocaleString("en-IN")} />
            <StatCard icon={ChartLineData01Icon} label="Average order" value={money(all.average)} />
            <StatCard icon={Store01Icon} label="Top branch" value={totals[0].name} pill={`${totals[0].share}% of sales`} />
          </div>
          <BranchSalesCharts days={days} daily={daily.map((d) => ({ ...d, date: dayLabel(String(d.date)) }))} series={series} products={sales.products} />
          <SimpleTable
            searchPlaceholder="Search branches..."
            empty="No branches."
            columns={[{ title: "Branch" }, { title: "Revenue", align: "right" }, { title: "Share", align: "right" }, { title: "Change", align: "right" }, { title: "Orders", align: "right" }, { title: "Average order", align: "right" }]}
            rows={totals.map((b) => ({ id: b.id, cells: [b.name, `₹${b.revenue.toLocaleString("en-IN")}`, `${b.share}%`, signed(b.change), b.orders.toLocaleString("en-IN"), `₹${b.average.toLocaleString("en-IN")}`] }))}
          />
        </>
      )}
    </div>
  )
}

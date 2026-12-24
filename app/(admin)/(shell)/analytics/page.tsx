import { peopleWord } from "@/lib/verticals/terms"
import { desc, gte } from "drizzle-orm"
import Link from "next/link"
import { ChartLineData01Icon, ShoppingBag01Icon, Store01Icon, UserMultiple02Icon, Wallet01Icon } from "@hugeicons/core-free-icons"

import { StatCard } from "@/components/dashboard/stat-card"
import { AnalyticsCharts } from "@/components/restaurant/analytics-charts"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { RangeSwitch, parseRange } from "@/components/restaurant/range-switch"
import { buttonVariants } from "@/components/ui/button"
import { ownsSeveralBranches } from "@/lib/auth/branches"
import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { statusLabel, workKind, type OrderStatus } from "@/lib/restaurant/orders"
import { takesVisits } from "@/lib/verticals"
import { FULFILMENT_LABEL, type Fulfilment } from "@/lib/restaurant/settings"
import { NOT_PLACED, averageOrderValue, countBy, dailyOrders, ordersByHour, ordersByWeekday, repeatStats, revenueByDish, startOfDayIst } from "@/lib/restaurant/stats"
import { orderPhoneKey } from "@/lib/restaurant/order-phone"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "Analytics" }
export const dynamic = "force-dynamic"

const money = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${v.toLocaleString("en-IN")}`)

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { dealer, owner } = await requireRestaurant()
  const several = owner && (await ownsSeveralBranches(dealer.id))
  const days = parseRange((await searchParams).days)
  const since = new Date(startOfDayIst(new Date()).getTime() - (days - 1) * 86_400_000)
  const rows = await scopedDb(dealer.id).orders.select(gte(orders.createdAt, since), { orderBy: [desc(orders.createdAt)], limit: 5000 })
  const visits = takesVisits(dealer.industry)
  const noun = visits ? "bookings" : "orders"
  const kept = rows.filter((o) => !NOT_PLACED.has(o.status))
  const cancelled = rows.filter((o) => o.status === "cancelled").length
  const revenue = kept.reduce((n, o) => n + o.total, 0)
  const repeat = repeatStats(rows.map((o) => ({ ...o, customerPhone: orderPhoneKey(o) })))
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Analytics" description={`Worked out from your ${noun} in the last ${days} days${rows.length >= 5000 ? " (latest 5,000)" : ""}. Cancelled ${noun} are left out of sales.`}>
        {several ? <Link href={`/analytics/branches?days=${days}`} className={buttonVariants({ variant: "outline" })}><HugeiconsIcon icon={Store01Icon} strokeWidth={2} data-icon="inline-start" />All branches</Link> : null}
        <RangeSwitch path="/analytics" days={days} />
      </PageHeader>
      {rows.length === 0 ? (
        <EmptyState title={`No ${noun} in this period`} body={visits ? "Charts appear once customers book." : `Charts appear once ${peopleWord(dealer.industry).toLowerCase()} place orders.`} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={Wallet01Icon} label="Revenue" value={money(revenue)} />
            <StatCard icon={ShoppingBag01Icon} label={visits ? "Bookings" : "Orders"} value={String(kept.length)} pill={cancelled ? `${cancelled} cancelled` : undefined} />
            <StatCard icon={ChartLineData01Icon} label={visits ? "Average booking" : "Average order"} value={money(averageOrderValue(rows))} />
            <StatCard icon={UserMultiple02Icon} label={peopleWord(dealer.industry)} value={String(repeat.guests)} pill={`${repeat.repeatRate}% returning`} />
          </div>
          <AnalyticsCharts
            visits={visits}
            d={{
              days,
              daily: dailyOrders(rows, days),
              hours: ordersByHour(rows),
              weekdays: ordersByWeekday(rows),
              dishes: revenueByDish(rows).map((x) => ({ name: x.name, revenue: x.revenue })),
              types: countBy(kept, (o) => FULFILMENT_LABEL[o.fulfilment as Fulfilment] ?? o.fulfilment),
              statuses: countBy(rows, (o) => statusLabel(o.status as OrderStatus, workKind(dealer.industry))),
              guests: [
                { key: "New", count: repeat.new },
                { key: "Returning", count: repeat.returning },
              ],
            }}
          />
        </>
      )}
    </div>
  )
}

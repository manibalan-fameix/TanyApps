"use client"

import { BarPlot, ChartCard, DonutPlot, TrendPlot, type Series, label } from "@/components/charts/charts"

export type AnalyticsData = {
  days: number
  daily: { date: string; orders: number; revenue: number }[]
  hours: { hour: string; orders: number }[]
  weekdays: { day: string; orders: number; revenue: number }[]
  dishes: { name: string; revenue: number }[]
  types: { key: string; count: number }[]
  statuses: { key: string; count: number }[]
  guests: { key: string; count: number }[]
}

const ORDERS = [{ key: "orders", name: "Orders" }]
const BOOKINGS = [{ key: "orders", name: "Bookings" }]
const slices = (rows: { key: string; count: number }[]) => rows.map((r) => ({ name: label(r.key), value: r.count }))

/** `visits` words the titles for a professional and leaves out the delivery and pickup split, which they do not have. */
export function AnalyticsCharts({ d, visits = false }: { d: AnalyticsData; visits?: boolean }) {
  const series = visits ? BOOKINGS : ORDERS
  const hint = `Last ${d.days} days`
  return (
    <div className="grid gap-4 lg:grid-cols-6">
      <ChartCard className="lg:col-span-4" hint={hint} title="Revenue per day">
        <TrendPlot money data={d.daily} series={[{ key: "revenue", name: "Revenue (₹)" }]} />
      </ChartCard>
      <ChartCard className="lg:col-span-2" hint={hint} title={visits ? "Bookings by status" : "Orders by status"}>
        <DonutPlot data={slices(d.statuses)} />
      </ChartCard>
      <ChartCard className="lg:col-span-3" hint={hint} title={visits ? "When customers book (hour)" : "Busiest hours"}>
        <BarPlot data={d.hours} category="hour" series={series} />
      </ChartCard>
      <ChartCard className="lg:col-span-3" hint={hint} title={visits ? "When customers book (day)" : "Busiest days"}>
        <BarPlot data={d.weekdays} category="day" series={series} />
      </ChartCard>
      <ChartCard className="lg:col-span-3" hint={hint} title={visits ? "Top services by revenue" : "Top dishes by revenue"}>
        <BarPlot horizontal money data={d.dishes} category="name" series={[{ key: "revenue", name: "Revenue (₹)" }]} />
      </ChartCard>
      {visits ? null : (
        <ChartCard className="lg:col-span-3" hint={hint} title="Delivery, pickup and dine in">
          <DonutPlot data={slices(d.types)} />
        </ChartCard>
      )}
      <ChartCard className={visits ? "lg:col-span-3" : "lg:col-span-2"} hint={hint} title={visits ? "New and returning customers" : "New and returning guests"}>
        <DonutPlot data={d.guests.map((g) => ({ name: g.key, value: g.count }))} />
      </ChartCard>
    </div>
  )
}

export function AreaChart({ days, rows }: { days: number; rows: { pincode: string; orders: number }[] }) {
  return (
    <ChartCard hint={`Last ${days} days`} title="Top pincodes by orders">
      <BarPlot horizontal data={rows} category="pincode" series={ORDERS} />
    </ChartCard>
  )
}

/** Every branch's sales, one colour each. */
export function BranchSalesCharts({ days, daily, series, products }: { days: number; daily: Record<string, string | number>[]; series: Series[]; products: { name: string; revenue: number }[] }) {
  const hint = `Last ${days} days`
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <ChartCard className="lg:col-span-3" hint={hint} title="Revenue per day by branch">
        <BarPlot money stacked data={daily} category="date" series={series} />
      </ChartCard>
      <ChartCard className="lg:col-span-2" hint={hint} title="Best sellers across branches">
        <BarPlot horizontal money data={products} category="name" series={[{ key: "revenue", name: "Revenue (₹)" }]} />
      </ChartCard>
    </div>
  )
}

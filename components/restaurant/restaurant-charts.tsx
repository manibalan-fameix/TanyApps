"use client"

import type { WorkKind } from "@/lib/restaurant/orders"
import { BarPlot, ChartCard, DonutPlot, TrendPlot, label } from "@/components/charts/charts"

export type DayRow = { date: string; orders: number; revenue: number }
export type DishRow = { name: string; qty: number }
export type CountRow = { key: string; count: number }

/** `statuses` arrive already worded for the business ("Packing" in a shop). `work` words the titles for a shop or a professional. */
export function RestaurantCharts({ days, daily, statuses, dishes, types, work = false }: { days: number; daily: DayRow[]; statuses: CountRow[]; dishes: DishRow[]; types: CountRow[]; work?: WorkKind }) {
  const visits = work === "visit"
  const hint = `Last ${days} days`
  return (
    <div className="grid gap-4 lg:grid-cols-6">
      <ChartCard className="lg:col-span-4" hint={hint} title={visits ? "Bookings per day" : "Orders per day"}>
        <TrendPlot data={daily} series={[{ key: "orders", name: visits ? "Bookings" : "Orders" }]} />
      </ChartCard>
      <ChartCard className="lg:col-span-2" hint={hint} title={visits ? "Bookings by status" : "Orders by status"}>
        <DonutPlot data={statuses.map((s) => ({ name: label(s.key), value: s.count }))} />
      </ChartCard>
      <ChartCard className={visits ? "lg:col-span-6" : "lg:col-span-3"} hint={hint} title={visits ? "Most booked services" : work ? "Best-selling products" : "Best-selling dishes"}>
        <BarPlot horizontal data={dishes} category="name" series={[{ key: "qty", name: visits ? "Booked" : "Sold" }]} />
      </ChartCard>
      {visits ? null : (
        <ChartCard className="lg:col-span-3" hint={hint} title={work ? "Delivery and pickup" : "Delivery, pickup and dine in"}>
          <BarPlot data={types.map((t) => ({ type: label(t.key), count: t.count }))} category="type" series={[{ key: "count", name: "Orders" }]} />
        </ChartCard>
      )}
    </div>
  )
}

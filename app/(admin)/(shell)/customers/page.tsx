import { desc } from "drizzle-orm"

import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { type CustomerRow, CustomersGrid } from "@/components/restaurant/restaurant-grids"
import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { summariseCustomers } from "@/lib/restaurant/customers"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { takesVisits } from "@/lib/verticals"

export const metadata = { title: "Customers" }
export const dynamic = "force-dynamic"

export default async function CustomersPage() {
  const { dealer } = await requireRestaurant()
  const rows = await scopedDb(dealer.id).orders.select(undefined, { orderBy: [desc(orders.createdAt)], limit: 2000 })
  const customers: CustomerRow[] = summariseCustomers(rows).map((c) => ({ id: c.phone, name: c.name, phone: c.phone, orders: c.orders, spent: c.spent, lastOrderAt: c.lastOrderAt.toISOString() }))
  const visits = takesVisits(dealer.industry)
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Customers" description={visits ? "People who have booked you, grouped by mobile number." : "Guests who have ordered, grouped by mobile number."} />
      {customers.length === 0 ? <EmptyState title={visits ? "No customers yet" : "No guests yet"} body={visits ? "Customers appear here after their first booking." : "Guests appear here after their first order."} /> : <CustomersGrid visits={visits} rows={customers} />}
    </div>
  )
}

import { desc } from "drizzle-orm"

import { OrderDetail, loadOrder, orderSubtitle } from "@/components/restaurant/order-detail"
import { OrderPopup } from "@/components/restaurant/order-popup"
import { OrderStatusBadge } from "@/components/restaurant/order-status-badge"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { type OrderRow, OrdersGrid } from "@/components/restaurant/restaurant-grids"
import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { expireUnpaidOrders } from "@/lib/restaurant/payments"
import { FULFILMENT_LABEL, type Fulfilment } from "@/lib/restaurant/settings"

export const metadata = { title: "Orders" }
export const dynamic = "force-dynamic"

/**
 * The orders table. `?order=<id>` opens that order in a pop-up over it; /orders/[id] stays as the full page for links from elsewhere.
 * The admin shell has no loading.tsx on purpose: its Suspense boundary hid and re-showed this table on every navigation, and the
 * Base UI menus in the toolbar then looped in their layout effects ("Maximum update depth exceeded", React error #185).
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order: picked } = await searchParams
  const { dealer } = await requireRestaurant()
  await expireUnpaidOrders(dealer.id)
  const all = await scopedDb(dealer.id).orders.select(undefined, { orderBy: [desc(orders.createdAt)], limit: 500 })
  const rows: OrderRow[] = all.map((o) => ({
    id: o.id,
    code: o.code,
    customer: o.customerName,
    phone: o.customerPhone,
    fulfilment: FULFILMENT_LABEL[o.fulfilment as Fulfilment],
    summary: o.lines.map((l) => `${l.qty}× ${l.name}`).join(", "),
    total: o.total,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
  }))
  const shop = dealer.industry === "retail"
  const fresh = all.filter((o) => o.status === "new").length
  const popup = typeof picked === "string" ? await loadOrder(Promise.resolve({ id: picked })) : null
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Orders" description={`${fresh} new · latest ${all.length} shown`} />
      {rows.length === 0 ? (
        <EmptyState title="No orders yet" body={shop ? "Orders from your shop page show up here as soon as customers place them." : "Orders from your menu page show up here as soon as guests place them."} />
      ) : (
        <OrdersGrid rows={rows} shop={shop} />
      )}
      {popup ? (
        <OrderPopup key={popup.order.id} title={`Order ${popup.order.code}`} description={orderSubtitle(popup.order)}>
          <div className="grid gap-4">
            <div>
              <OrderStatusBadge status={popup.order.status} shop={shop} />
            </div>
            <OrderDetail {...popup} />
          </div>
        </OrderPopup>
      ) : null}
    </div>
  )
}

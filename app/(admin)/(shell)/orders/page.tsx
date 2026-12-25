import { desc, inArray } from "drizzle-orm"
import { cookies } from "next/headers"

import { PushOffer } from "@/components/app/push-alerts"
import { OrderDetail, loadOrder, orderSubtitle } from "@/components/restaurant/order-detail"
import { OrderPopup } from "@/components/restaurant/order-popup"
import { OrderStatusBadge } from "@/components/restaurant/order-status-badge"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import type { OrderRow } from "@/components/restaurant/order-row-actions"
import { OrdersView } from "@/components/restaurant/orders-view"
import { appointments, menuItems, orders, shipments } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { expireUnpaidOrders } from "@/lib/restaurant/payments"
import { orderPhotos } from "@/lib/restaurant/order-board"
import { workKind } from "@/lib/restaurant/orders"
import { getShippingAccount } from "@/lib/shipping/store"
import { ORDERS_VIEW_COOKIE, readOrdersView } from "@/lib/restaurant/orders-view"
import { FULFILMENT_LABEL, type Fulfilment } from "@/lib/restaurant/settings"

export const metadata = { title: "Orders" }
export const dynamic = "force-dynamic"

/**
 * The orders, as a table or a Kanban board. `?order=<id>` opens that order in a panel beside it; /orders/[id] stays as the full page for links from elsewhere.
 * The admin shell has no loading.tsx on purpose: its Suspense boundary hid and re-showed this table on every navigation, and the
 * Base UI menus in the toolbar then looped in their layout effects ("Maximum update depth exceeded", React error #185).
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order: picked } = await searchParams
  const { dealer } = await requireRestaurant()
  await expireUnpaidOrders(dealer.id)
  const all = await scopedDb(dealer.id).orders.select(undefined, { orderBy: [desc(orders.createdAt)], limit: 500 })
  const work = workKind(dealer.industry)
  const visits = work === "visit"
  const startOf = new Map(visits && all.length ? (await scopedDb(dealer.id).appointments.select(inArray(appointments.orderId, all.map((o) => o.id)))).map((a) => [a.orderId, a.startsAt.toISOString()]) : [])
  const itemIds = [...new Set(all.flatMap((o) => o.lines.map((l) => l.itemId)))]
  const items = itemIds.length ? await scopedDb(dealer.id).menuItems.select(inArray(menuItems.id, itemIds)) : []
  const photoOf = new Map(items.flatMap((i) => (i.imageUrl ? [[i.id, i.imageUrl] as const] : [])))
  // Which delivery orders can go by courier, and which already have a parcel booked.
  const deliveries = all.filter((o) => o.fulfilment === "delivery" && o.status !== "completed" && o.status !== "cancelled").map((o) => o.id)
  const [courierAccount, parcels] = deliveries.length ? await Promise.all([getShippingAccount(dealer.id), scopedDb(dealer.id).shipments.select(inArray(shipments.orderId, deliveries))]) : [null, []]
  const booked = new Set(parcels.filter((p) => p.stage !== "cancelled").map((p) => p.orderId))
  const canBook = courierAccount !== null && courierAccount.status !== "failed"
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
    updatedAt: o.updatedAt.toISOString(),
    fulfilmentKey: o.fulfilment as Fulfilment,
    riderAssigned: o.partnerId !== null,
    courier: booked.has(o.id) ? "booked" : canBook && o.fulfilment === "delivery" ? "can_book" : "none",
    cashDue: o.paymentMethod === "cod" && o.paymentStatus !== "paid",
    paid: o.paymentStatus === "paid",
    startsAt: startOf.get(o.id) ?? null,
    items: o.lines.map((l) => `${l.qty}× ${l.name}${l.portion ? ` (${l.portion})` : ""}`),
    ...orderPhotos(o.lines, photoOf),
  }))
  const fresh = all.filter((o) => o.status === "new").length
  const title = visits ? "Bookings" : "Orders"
  const description = `${fresh} new · latest ${all.length} shown`
  const popup = typeof picked === "string" ? await loadOrder(Promise.resolve({ id: picked })) : null
  return (
    <div className="flex w-full flex-col gap-6 max-md:gap-4">
      <PushOffer shopId={dealer.id} noun={visits ? "booking" : "order"} />
      {rows.length === 0 ? (
        <>
          <PageHeader title={title} description={description} />
          <EmptyState title={visits ? "No bookings yet" : "No orders yet"} body={visits ? "Bookings from your page show up here as soon as customers make them." : work ? "Orders from your shop page show up here as soon as customers place them." : "Orders from your menu page show up here as soon as guests place them."} />
        </>
      ) : (
        <OrdersView title={title} description={description} rows={rows} work={work} initialView={readOrdersView((await cookies()).get(ORDERS_VIEW_COOKIE)?.value)} now={new Date().getTime()} />
      )}
      {popup ? (
        <OrderPopup title={`${visits ? "Booking" : "Order"} ${popup.order.code}`} description={orderSubtitle(popup.order)}>
          <div key={popup.order.id} className="grid gap-4">
            <div>
              <OrderStatusBadge status={popup.order.status} work={work} />
            </div>
            <OrderDetail {...popup} />
          </div>
        </OrderPopup>
      ) : null}
    </div>
  )
}

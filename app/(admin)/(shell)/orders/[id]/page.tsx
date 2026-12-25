import Link from "next/link"

import { OrderDetail, loadOrder, orderSubtitle } from "@/components/restaurant/order-detail"
import { OrderStatusBadge } from "@/components/restaurant/order-status-badge"
import { workKind } from "@/lib/restaurant/orders"
import { isBooking } from "@/lib/restaurant/settings"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata = { title: "Order" }
export const dynamic = "force-dynamic"

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await loadOrder(params)
  const o = data.order
  return (
    <div className="grid w-full gap-6">
      <Link href="/orders" className="text-sm text-muted-foreground underline">{isBooking(o.fulfilment) ? "All bookings" : "All orders"}</Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{isBooking(o.fulfilment) ? "Booking" : "Order"} {o.code} <OrderStatusBadge status={o.status} work={workKind(data.dealer.industry)} /></CardTitle>
          <CardDescription>{orderSubtitle(o)}</CardDescription>
        </CardHeader>
        <CardContent>
          <OrderDetail {...data} />
        </CardContent>
      </Card>
    </div>
  )
}

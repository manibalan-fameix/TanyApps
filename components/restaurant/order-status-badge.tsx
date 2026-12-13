import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { stepIcon } from "@/components/restaurant/store/order-sheet"
import { Badge } from "@/components/ui/badge"
import { type OrderStatus, statusLabel } from "@/lib/restaurant/orders"

/** An order's status, with the same icon the guest sees for that step. */
export function OrderStatusBadge({ status, shop = false }: { status: string; /** A shop (retail): "Packing" rather than "Preparing". */ shop?: boolean }) {
  const s = status as OrderStatus
  return (
    <Badge variant={s === "new" ? "default" : s === "cancelled" ? "destructive" : s === "completed" ? "outline" : "secondary"}>
      <HugeiconsIcon icon={s === "cancelled" ? Cancel01Icon : stepIcon(s, shop)} data-icon="inline-start" />
      {statusLabel(s, shop)}
    </Badge>
  )
}

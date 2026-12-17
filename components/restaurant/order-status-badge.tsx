import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { stepIcon } from "@/components/restaurant/store/order-sheet"
import { Badge } from "@/components/ui/badge"
import { type OrderStatus, type WorkKind, statusLabel } from "@/lib/restaurant/orders"

/** An order's status, with the same icon the guest sees for that step. */
export function OrderStatusBadge({ status, work = false }: { status: string; /** A shop says "Packing" where a restaurant says "Preparing"; a professional says "In progress". */ work?: WorkKind }) {
  const s = status as OrderStatus
  return (
    <Badge variant={s === "new" ? "default" : s === "cancelled" ? "destructive" : s === "completed" ? "outline" : "secondary"}>
      <HugeiconsIcon icon={s === "cancelled" ? Cancel01Icon : stepIcon(s, work)} data-icon="inline-start" />
      {statusLabel(s, work)}
    </Badge>
  )
}

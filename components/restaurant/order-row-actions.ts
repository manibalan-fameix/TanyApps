import type { RowAction } from "@/components/data-table/data-table-row-actions"
import { type OrderStatus, type WorkKind, nextStatuses, statusLabel } from "@/lib/restaurant/orders"
import type { Fulfilment } from "@/lib/restaurant/settings"

/** One order as the Orders page shows it, in the table and on the Kanban board. */
export type OrderRow = {
  id: string
  code: string
  customer: string
  phone: string
  fulfilment: string
  summary: string
  total: number
  status: string
  createdAt: string
  updatedAt: string
  fulfilmentKey: Fulfilment
  riderAssigned: boolean
  cashDue: boolean
  paid: boolean
  /** When the visit starts (TanyExpert). */
  startsAt?: string | null
  /** Each item with its quantity and portion, for the Kanban card. */
  items: string[]
  photos: { url: string; name: string }[]
  /** Different items the photos leave out. */
  morePhotos: number
  /** Courier: the shop can book one from its Shiprocket account, or one is booked for this order already. */
  courier?: "none" | "can_book" | "booked"
}

/** An influencer reads the brief and says yes or no, so the first step is worded that way. */
export const deciding = (o: Pick<OrderRow, "status" | "fulfilmentKey">) => o.fulfilmentKey === "online" && o.status === "new"

/** What the toast says once an order has moved. */
export function moveMessage(o: OrderRow, to: OrderStatus, work: WorkKind, cash: boolean): string {
  const Noun = work === "visit" ? "Booking" : "Order"
  if (to === "cancelled") return deciding(o) ? "Booking declined" : `${Noun} cancelled`
  if (to === "completed" && cash) return `${Noun} completed and marked paid`
  if (to === "completed" && o.cashDue) return `${Noun} completed, still unpaid`
  return `${Noun} marked ${statusLabel(to, work).toLowerCase()}`
}

/** What staff are asked before an order is cancelled or declined. */
export function cancelQuestion(o: OrderRow, work: WorkKind): { title: string; description: string } {
  const visits = work === "visit"
  return {
    title: `${deciding(o) ? "Decline" : "Cancel"} ${visits ? "booking" : "order"} ${o.code}?`,
    description: o.fulfilmentKey === "online" ? "An online payment is refunded in full." : visits ? "The time is free again, and an online payment is refunded in full." : "The customer is told, and a paid online order is refunded in full.",
  }
}

/** The order's row menu: View, a Status submenu with the current status ticked and the next step offered, and Cancel last. */
export function orderActions(o: OrderRow, work: WorkKind, open: () => void, move: (to: OrderStatus, cash: boolean) => void): (RowAction | false)[] {
  const current = o.status as OrderStatus
  const declines = deciding(o)
  const next = nextStatuses(current, o.fulfilmentKey)
  const forward = next.filter((s) => s !== "cancelled")
  const optionLabel = (s: OrderStatus) =>
    s === "completed" && o.cashDue
      ? o.fulfilmentKey === "online" ? "Completed, payment received" : "Completed, cash received"
      : s === "out_for_delivery" && o.fulfilmentKey === "delivery" && !o.riderAssigned
        ? "Out for delivery (own staff)"
        : declines && s === "confirmed"
          ? "Accept"
          : statusLabel(s, work)
  return [
    { label: "View", onClick: open },
    forward.length > 0 && {
      label: "Status",
      value: current,
      options: [{ value: current, label: statusLabel(current, work) }, ...forward.map((s) => ({ value: s, label: optionLabel(s) }))],
      onSelect: (v: string) => {
        if (v !== current) move(v as OrderStatus, v === "completed" && o.cashDue)
      },
    },
    next.includes("cancelled") && {
      label: declines ? "Decline booking" : work === "visit" ? "Cancel booking" : "Cancel order",
      destructive: true,
      confirm: cancelQuestion(o, work),
      onClick: () => move("cancelled", false),
    },
  ]
}

/** The rules of the Kanban view of orders: which columns there are, what is in them, and where a card may go. */
import { type OrderStatus, type WorkKind, nextStatuses, timelineFor } from "./orders"
import type { Fulfilment } from "./settings"

export type BoardOrder = {
  id: string
  status: string
  fulfilmentKey: Fulfilment
  riderAssigned: boolean
  cashDue: boolean
  createdAt: string
  updatedAt: string
  startsAt?: string | null
  /** Courier: the shop can book one from its Shiprocket account, or one is booked for this order already. */
  courier?: "none" | "can_book" | "booked"
}

/** Finished orders pile up, so those columns show only the latest ones. The table has them all. */
export const CLOSED_SHOWN = 20
export const isClosed = (s: OrderStatus) => s === "completed" || s === "cancelled"

/**
 * The columns, left to right: this business's own steps, then Cancelled. "Out for delivery" needs a delivery order, and "Awaiting
 * payment" an unpaid one. A status that is on no timeline still gets a column when an order has it, so no order is ever hidden.
 */
export function boardColumns(rows: Pick<BoardOrder, "status" | "fulfilmentKey">[], work: WorkKind): OrderStatus[] {
  const has = (f: Fulfilment) => rows.some((r) => r.fulfilmentKey === f)
  const steps = timelineFor(work === "visit" ? (has("online") && !has("visit") ? "online" : "visit") : has("delivery") ? "delivery" : "pickup")
  const present = new Set(rows.map((r) => r.status as OrderStatus))
  const open = steps.filter((s) => s !== "completed")
  const extra = [...present].filter((s) => s !== "pending_payment" && !isClosed(s) && !open.includes(s))
  return [...(present.has("pending_payment") ? (["pending_payment"] as const) : []), ...open, ...extra, "completed", "cancelled"]
}

/** A column's orders: the longest waiting first (a visit by its time), and in a finished column the latest first. */
export function columnOrders<T extends BoardOrder>(rows: T[], status: OrderStatus): T[] {
  const list = rows.filter((r) => r.status === status)
  if (isClosed(status)) return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const due = (r: T) => r.startsAt ?? r.createdAt
  return list.sort((a, b) => due(a).localeCompare(due(b)))
}

/** Whether a card may be dropped on a column: the next step, or Cancelled. The server checks the same rule. */
export const canMove = (o: BoardOrder, to: OrderStatus): boolean => nextStatuses(o.status as OrderStatus, o.fulfilmentKey).includes(to)

/** The step the card's button offers. */
export const nextStep = (o: BoardOrder): OrderStatus | null => nextStatuses(o.status as OrderStatus, o.fulfilmentKey).find((s) => s !== "cancelled") ?? null

export type MoveQuestionKind = "cancel" | "cash" | "own_staff" | "ship"

/**
 * What staff must answer before a move: cancelling, whether the cash came in, or how a delivery goes out. With no delivery
 * partner, a shop that can book a courier is asked courier or own staff; one that cannot, whether its own staff take it. A
 * parcel already booked goes out with its courier, so nothing is asked.
 */
export function moveQuestion(o: BoardOrder, to: OrderStatus): MoveQuestionKind | null {
  if (to === "cancelled") return "cancel"
  if (to === "completed" && o.cashDue) return "cash"
  if (to === "out_for_delivery" && o.fulfilmentKey === "delivery" && !o.riderAssigned) {
    if (o.courier === "booked") return null
    return o.courier === "can_book" ? "ship" : "own_staff"
  }
  return null
}

/** How long ago an order came in, in the few characters a card has room for. */
export function agoLabel(iso: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (min < 1) return "Just now"
  if (min < 60) return `${min} min ago`
  if (min < 24 * 60) return `${Math.floor(min / 60)} hr ago`
  const days = Math.floor(min / (24 * 60))
  return `${days} ${days === 1 ? "day" : "days"} ago`
}

const MAX_PHOTOS = 3

/** The photos on an order's card: one per different item that has a photo, up to three, and how many different items are not pictured. */
export function orderPhotos(lines: { itemId: string; name: string }[], photoOf: ReadonlyMap<string, string>): { photos: { url: string; name: string }[]; morePhotos: number } {
  const items = [...new Map(lines.map((l) => [l.itemId, l])).values()]
  const photos = items.flatMap((l) => {
    const url = photoOf.get(l.itemId)
    return url ? [{ url, name: l.name }] : []
  })
  const shown = photos.slice(0, MAX_PHOTOS)
  return { photos: shown, morePhotos: shown.length ? items.length - shown.length : 0 }
}

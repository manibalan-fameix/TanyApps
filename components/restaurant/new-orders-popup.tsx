"use client"

import { useEffect, useState } from "react"

import { Popup, PopupFooter } from "@/components/restaurant/popup"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { agoLabel } from "@/lib/restaurant/order-board"
import type { OrderAlert } from "@/lib/restaurant/admin-actions"
import type { ReturnAlert } from "@/lib/returns/shop"
import { dateLabel, timeLabel } from "@/lib/experts/slots"
import {
  FULFILMENT_LABEL,
  type Fulfilment,
  isBooking,
} from "@/lib/restaurant/settings"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const timeFmt = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
})

const RETURN_LABEL: Record<ReturnAlert["kind"], string> = {
  request: "New return request",
  help: "Needs help",
  message: "New message",
  overdue: "Still waiting for your reply",
  withdrawn: "Return cancelled by customer",
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/** Every new order and return conversation waiting to be looked at, stacked in one pop-up. Open while there is at least one. */
export function NewOrdersPopup({
  orders,
  returns,
  onOpen,
  onOpenReturn,
  onDismissAll,
}: {
  orders: OrderAlert[]
  returns: ReturnAlert[]
  onOpen: (id: string) => void
  onOpenReturn: (id: string) => void
  onDismissAll: () => void
}) {
  const now = useNow(orders.length > 0)
  const title = [
    orders.length
      ? count(
          orders.length,
          isBooking(orders[0].fulfilment) ? "new booking" : "new order"
        )
      : "",
    returns.length ? count(returns.length, "return update") : "",
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <Popup
      open={orders.length + returns.length > 0}
      onOpenChange={(open) => !open && onDismissAll()}
      title={title}
      description="Newest first. Open one to act on it."
      size="sm"
      keepOpenOnOutsideClick
    >
      <ul aria-live="polite" className="grid gap-2">
        {returns.map((r) => (
          <li
            key={r.id}
            className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
          >
            <div className="grid min-w-0 gap-0.5">
              <p className="font-medium">
                {RETURN_LABEL[r.kind]} · {r.code}
              </p>
              <p className="truncate text-muted-foreground">{r.customerName}</p>
              <p className="text-xs text-muted-foreground">
                Order {r.orderCode} · {timeFmt.format(new Date(r.at))}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              onClick={() => onOpenReturn(r.id)}
            >
              Open chat
            <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Button>
          </li>
        ))}
        {orders.map((o) => (
          <li key={o.id}>
            <AlertCard order={o} now={now} onOpen={() => onOpen(o.id)} />
          </li>
        ))}
      </ul>
      <PopupFooter>
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onDismissAll}>
            Dismiss all
          </Button>
        </div>
      </PopupFooter>
    </Popup>
  )
}

const ITEMS_SHOWN = 3

/** The clock for "2 min ago", ticking only while there is an order to show. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [on])
  return now
}

/** One new order, drawn like its card on the Orders board: item photos, number and total, who, what, and how it is paid. */
function AlertCard({
  order: o,
  now,
  onOpen,
}: {
  order: OrderAlert
  now: number
  onOpen: () => void
}) {
  const booking = isBooking(o.fulfilment)
  const more = o.items.length - ITEMS_SHOWN
  return (
    <Card size="sm" className="relative gap-0 rounded-lg py-0 shadow-none">
      {o.photos.length ? (
        <div className="flex h-24 gap-px bg-border">
          {o.photos.map((p, i) => (
            <div key={p.url} className="relative min-w-0 flex-1 bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.url}
                alt={p.name}
                title={p.name}
                loading="lazy"
                className="size-full object-cover"
              />
              {i === o.photos.length - 1 && o.morePhotos > 0 ? (
                <Badge
                  variant="secondary"
                  className="absolute right-1 bottom-1"
                >
                  +{o.morePhotos}
                </Badge>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="grid gap-2 p-3">
        <div className="flex items-center gap-2">
          {/* Covers the card, so a tap anywhere opens the order. */}
          <button
            type="button"
            onClick={onOpen}
            className="font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {o.code}
          </button>
          <span className="ml-auto font-semibold">
            ₹{o.total.toLocaleString("en-IN")}
          </span>
        </div>
        <p className="truncate text-muted-foreground">{o.customerName}</p>
        <ul className="grid gap-0.5">
          {o.items.slice(0, ITEMS_SHOWN).map((item, i) => (
            <li key={i} className="line-clamp-2">
              {item}
            </li>
          ))}
          {more > 0 ? (
            <li className="text-xs text-muted-foreground">+{more} more</li>
          ) : null}
        </ul>
        {o.visitAt ? (
          <p className="text-xs font-medium">{`${dateLabel(new Date(o.visitAt))}, ${timeLabel(new Date(o.visitAt))}`}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {booking ? null : (
            <Badge variant="secondary">
              {FULFILMENT_LABEL[o.fulfilment as Fulfilment]}
            </Badge>
          )}
          {o.paid ? (
            <Badge variant="live">Paid</Badge>
          ) : o.cashDue ? (
            <Badge variant="secondary">To collect</Badge>
          ) : null}
          <span className="ml-auto">{agoLabel(o.createdAt, now)}</span>
        </div>
        <Button
          type="button"
          size="sm"
          className="relative w-full"
          onClick={onOpen}
        >
          Open {booking ? "booking" : "order"}
        <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Button>
      </div>
    </Card>
  )
}

"use client"

import Link from "next/link"
import { useEffect } from "react"

import { useOrderAlerts } from "@/components/restaurant/order-alerts"
import { ORDER_SOUNDS, asOrderSound } from "@/components/restaurant/order-sound"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { dateLabel, timeLabel } from "@/lib/experts/slots"
import { FULFILMENT_LABEL, type Fulfilment } from "@/lib/restaurant/settings"
import { VolumeHighIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const dateFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" })

export function NotificationsPanel({ visits = false }: { /** A professional takes bookings, not orders. */ visits?: boolean }) {
  const noun = visits ? "booking" : "order"
  const a = useOrderAlerts()
  const { markAllSeen } = a
  // Opening this page counts as reading what is listed.
  useEffect(() => {
    markAllSeen()
  }, [markAllSeen, a.recent.length])
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={a.connected ? "live" : "secondary"} className="max-md:mr-auto">{a.connected ? `Watching for ${noun}s` : "Offline. Retrying…"}</Badge>
        {!a.soundOn ? <Button size="sm" variant="outline" onClick={a.enableSound}><HugeiconsIcon icon={VolumeHighIcon} strokeWidth={2} data-icon="inline-start" />Enable sound</Button> : <Badge variant="live">Sound on</Badge>}
        <Button size="sm" variant="outline" onClick={a.toggleMuted}>{a.muted ? "Unmute" : "Mute"}</Button>
      </div>
      {visits ? null : (
        <Card>
          <CardHeader>
            <CardTitle id="order-sound-title">New order sound</CardTitle>
            <CardDescription>Plays on this device while Tany is open. When Tany is closed, your phone or computer uses its own alert sound.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Select items={ORDER_SOUNDS} value={a.orderSound} onValueChange={(v) => a.chooseSound(asOrderSound(v))}>
              <SelectTrigger aria-labelledby="order-sound-title" className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>{ORDER_SOUNDS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" onClick={() => a.chooseSound(a.orderSound)}><HugeiconsIcon icon={VolumeHighIcon} strokeWidth={2} data-icon="inline-start" />Play</Button>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Recent {noun} alerts</CardTitle>
          <CardDescription>{visits ? "Bookings that arrived while this window was open. For the full list, open Bookings." : "Orders that arrived while this window was open. For the full list, open Orders."}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {a.recent.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No new {noun}s yet. While Tany is open, a sound plays when one arrives.</p>
          ) : (
            a.recent.map((o) => (
              <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors hover:bg-muted/60">
                <div>
                  <p className="font-medium">New {noun} {o.code}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{o.customerName} · {o.visitAt ? `Visit on ${dateLabel(new Date(o.visitAt))}, ${timeLabel(new Date(o.visitAt))}` : `${o.itemCount} ${o.itemCount === 1 ? "item" : "items"} · ${FULFILMENT_LABEL[o.fulfilment as Fulfilment] ?? o.fulfilment}`}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{dateFmt.format(new Date(o.createdAt))}</p>
                </div>
                <span className="text-base font-semibold text-primary">₹{o.total.toLocaleString("en-IN")}</span>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}

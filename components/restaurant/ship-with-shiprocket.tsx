"use client"

import { useTransition } from "react"

import { ActionButton } from "@/components/restaurant/action-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cancelShipment, labelLink, refreshShipment } from "@/lib/shipping/actions"
import { toast } from "@/lib/toast"
import { ArrowUpRight01Icon, PrinterIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type ShipmentView = {
  awb: string | null
  courierName: string | null
  status: string
  stage: string
  events: { at: string; status: string; location?: string }[]
}

const STAGE: Record<string, { label: string; variant: "default" | "live" | "secondary" | "destructive" }> = {
  booked: { label: "Booked", variant: "default" },
  in_transit: { label: "On the way", variant: "live" },
  delivered: { label: "Delivered", variant: "secondary" },
  returned: { label: "Returning", variant: "destructive" },
}

const title = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())

/**
 * Opens the parcel's label from Shiprocket to print. The tab is opened on the tap itself (browsers block one opened later) and
 * pointed at the label once Shiprocket gives a fresh link.
 */
function PrintLabel({ orderId }: { orderId: string }) {
  const [pending, start] = useTransition()
  const print = () => {
    const tab = window.open("about:blank", "_blank")
    start(async () => {
      const result = await labelLink(orderId)
      if (!result.ok) {
        tab?.close()
        return void toast.error(result.error)
      }
      if (tab) tab.location.href = result.url
      else window.location.href = result.url
    })
  }
  return (
    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={print}><HugeiconsIcon icon={PrinterIcon} strokeWidth={2} data-icon="inline-start" />
      {pending ? "Getting label…" : "Print label"}
    </Button>
  )
}

/** A booked parcel: courier, AWB, label, where it is, and cancel while the courier has not collected it. */
export function ShipmentBox({ orderId, shipment }: { orderId: string; shipment: ShipmentView }) {
  const stage = STAGE[shipment.stage] ?? STAGE.booked
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={stage.variant}>{stage.label}</Badge>
        <span>{shipment.courierName || "Courier"}{shipment.awb ? ` · AWB ${shipment.awb}` : ""}</span>
      </div>
      <p className="text-muted-foreground">Shiprocket: {title(shipment.status)}</p>
      {shipment.events.length > 0 ? (
        <ul className="grid gap-1 text-xs text-muted-foreground">
          {shipment.events.slice(0, 3).map((e, i) => (
            <li key={i}>{e.at} · {e.status}{e.location ? ` · ${e.location}` : ""}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {shipment.awb ? <PrintLabel orderId={orderId} /> : null}
        {shipment.awb ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://shiprocket.co/tracking/${encodeURIComponent(shipment.awb)}`} target="_blank" rel="noreferrer" />}>Tracking page<HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Button>
        ) : null}
        <ActionButton action={refreshShipment.bind(null, orderId)} success="Tracking updated"><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Update tracking</ActionButton>
        {shipment.stage === "booked" ? (
          <ActionButton action={cancelShipment.bind(null, orderId)} variant="ghost" confirm="Cancel this shipment in Shiprocket? The courier charge goes back to your Shiprocket wallet." confirmLabel="Cancel shipment" success="Shipment cancelled">Cancel shipment</ActionButton>
        ) : null}
      </div>
    </div>
  )
}

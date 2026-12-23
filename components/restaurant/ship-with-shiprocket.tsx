"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { ActionButton } from "@/components/restaurant/action-button"
import { ToggleChip } from "@/components/app/toggle-chip"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cancelShipment, quoteShipment, refreshShipment, shipOrder, type ShipQuote } from "@/lib/shipping/actions"
import { toast } from "@/lib/toast"

export type ShipmentView = {
  awb: string | null
  courierName: string | null
  labelUrl: string | null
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
        {shipment.labelUrl ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={shipment.labelUrl} target="_blank" rel="noreferrer" />}>Print label</Button>
        ) : null}
        {shipment.awb ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://shiprocket.co/tracking/${encodeURIComponent(shipment.awb)}`} target="_blank" rel="noreferrer" />}>Tracking page</Button>
        ) : null}
        <ActionButton action={refreshShipment.bind(null, orderId)} success="Tracking updated">Update tracking</ActionButton>
        {shipment.stage === "booked" ? (
          <ActionButton action={cancelShipment.bind(null, orderId)} variant="ghost" confirm="Cancel this shipment in Shiprocket? The courier charge goes back to your Shiprocket wallet." success="Shipment cancelled">Cancel shipment</ActionButton>
        ) : null}
      </div>
    </div>
  )
}

/** Weight and size, then the couriers that can take it with their price, then book. */
export function ShipWithShiprocket({ orderId, cod, total, quickPossible }: { orderId: string; cod: boolean; total: number; /** Both the shop's and the customer's pins are known, so Shiprocket Quick can be offered. */ quickPossible: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [parcel, setParcel] = useState({ weightKg: "0.5", lengthCm: "20", breadthCm: "15", heightCm: "10" })
  const [quote, setQuote] = useState<ShipQuote | null>(null)
  const [courierId, setCourierId] = useState<number | null>(null)
  const [place, setPlace] = useState({ city: "", state: "" })
  const [quick, setQuick] = useState(false)
  const [pending, start] = useTransition()

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
        Ship with Shiprocket
      </Button>
    )
  }

  const setSize = (key: keyof typeof parcel) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setParcel((p) => ({ ...p, [key]: e.target.value }))
    setQuote(null)
  }

  const check = () =>
    start(async () => {
      const result = await quoteShipment(orderId, parcel, quick)
      if (!result.ok) return void toast.error(result.error)
      setQuote(result.quote)
      setCourierId(result.quote.recommended && result.quote.couriers.some((c) => c.id === result.quote.recommended) ? result.quote.recommended : (result.quote.couriers[0]?.id ?? null))
      setPlace({ city: result.quote.city, state: result.quote.state })
    })

  const book = () =>
    start(async () => {
      const result = await shipOrder(orderId, { ...parcel, ...place, quick, courierId: courierId ?? undefined })
      if (!result.ok) return void toast.error(result.error)
      toast.success(quick ? "Rider booked. Keep the parcel ready for pickup." : "Courier booked. Print the label and pack the parcel.")
      router.refresh()
    })

  const chosen = quote?.couriers.find((c) => c.id === courierId)
  return (
    <div className="grid gap-3 rounded-lg border p-3">
      {quickPossible ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <ToggleChip on={!quick} onClick={() => { setQuick(false); setQuote(null) }}>Courier</ToggleChip>
            <ToggleChip on={quick} onClick={() => { setQuick(true); setQuote(null) }}>Quick, same day</ToggleChip>
          </div>
          <p className="text-xs text-muted-foreground">{quick ? "A local rider from Shiprocket Quick collects from your shop and drops at the customer's pin." : "A courier company carries the parcel, usually in 1 to 5 days."}</p>
        </div>
      ) : null}
      <FieldGroup className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field>
          <FieldLabel htmlFor="ship-weight">Weight (kg)</FieldLabel>
          <Input id="ship-weight" inputMode="decimal" value={parcel.weightKg} onChange={setSize("weightKg")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="ship-l">Length (cm)</FieldLabel>
          <Input id="ship-l" inputMode="decimal" value={parcel.lengthCm} onChange={setSize("lengthCm")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="ship-b">Width (cm)</FieldLabel>
          <Input id="ship-b" inputMode="decimal" value={parcel.breadthCm} onChange={setSize("breadthCm")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="ship-h">Height (cm)</FieldLabel>
          <Input id="ship-h" inputMode="decimal" value={parcel.heightCm} onChange={setSize("heightCm")} />
        </Field>
      </FieldGroup>
      {quote ? (
        <>
          <div className="grid gap-2">
            <p className="font-medium">{quick ? "Rider" : "Courier"}</p>
            <div className="flex flex-wrap gap-2">
              {quote.couriers.map((c) => (
                <ToggleChip key={c.id} on={c.id === courierId} onClick={() => setCourierId(c.id)}>
                  {c.name} · ₹{c.rate}{c.days ? ` · ${c.days}` : ""}
                </ToggleChip>
              ))}
            </div>
          </div>
          <FieldGroup className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="ship-city">City</FieldLabel>
              <Input id="ship-city" value={place.city} onChange={(e) => setPlace((p) => ({ ...p, city: e.target.value }))} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ship-state">State</FieldLabel>
              <Input id="ship-state" value={place.state} onChange={(e) => setPlace((p) => ({ ...p, state: e.target.value }))} />
            </Field>
          </FieldGroup>
          {quote.previewOnly ? (
            <p className="text-xs text-destructive">Prices from your shop&apos;s pin ({quote.pickupPincode}). To book, switch on a pickup address in Shiprocket and choose it in Settings → Shipping.</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {chosen ? `₹${chosen.rate} comes from your Shiprocket wallet. ` : ""}
            {cod ? `The courier collects ₹${total.toLocaleString("en-IN")} in cash.` : "Paid already, so the courier collects nothing."}
          </p>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
        {quote ? (
          <Button type="button" size="sm" disabled={pending || !courierId || quote.previewOnly} onClick={book}>{quick ? "Book rider" : "Book courier"}</Button>
        ) : (
          <Button type="button" size="sm" disabled={pending} onClick={check}>{quick ? "See riders" : "See couriers"}</Button>
        )}
      </div>
    </div>
  )
}

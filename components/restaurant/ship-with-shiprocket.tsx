"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { ActionButton } from "@/components/restaurant/action-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cancelShipment, labelLink, quoteShipment, refreshShipment, shipOrder, type ShipQuote } from "@/lib/shipping/actions"
import type { Parcel, Picks } from "@/lib/shipping/parcel"
import { cn } from "@/lib/utils"
import { toast } from "@/lib/toast"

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
    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={print}>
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

const TAGS: [keyof Picks, string][] = [["usual", "Your usual"], ["cheapest", "Cheapest"], ["fastest", "Fastest"]]
const tagsOf = (picks: Picks, key: string) => TAGS.filter(([k]) => picks[k] === key).map(([, label]) => label)

const text = (p: Parcel) => ({ weightKg: String(p.weightKg), lengthCm: String(p.lengthCm), breadthCm: String(p.breadthCm), heightCm: String(p.heightCm) })

/**
 * The delivery options for a packed order, priced by Shiprocket: couriers and same-day riders together, with the cheapest, the
 * fastest and the shop's usual tagged and the cheapest (or the usual) already chosen, so booking is one tap. With `auto` the
 * prices are asked for as soon as the order is opened; the parcel and the address can still be changed before booking.
 */
export function ShipWithShiprocket({ orderId, cod, total, auto, parcel: suggested }: { orderId: string; cod: boolean; total: number; /** The order is packed: price it at once. */ auto: boolean; /** The shop's usual box, sized to this order. */ parcel: Parcel }) {
  const router = useRouter()
  const [open, setOpen] = useState(auto)
  const [parcel, setParcel] = useState(() => text(suggested))
  const [editing, setEditing] = useState(false)
  const [quote, setQuote] = useState<ShipQuote | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [place, setPlace] = useState({ city: "", state: "" })
  const [showAll, setShowAll] = useState(false)
  const [pending, start] = useTransition()

  const check = (size?: typeof parcel) =>
    start(async () => {
      const result = await quoteShipment(orderId, size)
      if (!result.ok) return void toast.error(result.error)
      const q = result.quote
      setQuote(q)
      setParcel(text(q.parcel))
      setChosen(q.picks.usual ?? q.picks.cheapest)
      setPlace({ city: q.city, state: q.state })
      setEditing(false)
    })

  // A packed order is priced the moment it is opened.
  const asked = useRef(false)
  useEffect(() => {
    if (!auto || asked.current) return
    asked.current = true
    // Also when the order was just marked ready on this page, which refreshes it without a new box.
    setOpen(true)
    check()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto])

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => { setOpen(true); check() }}>
        See delivery options
      </Button>
    )
  }

  const option = quote?.options.find((o) => o.key === chosen) ?? null
  const book = () =>
    option &&
    start(async () => {
      const result = await shipOrder(orderId, { ...parcel, ...place, quick: option.quick, courierId: option.courierId ?? undefined, name: option.name })
      if (!result.ok) return void toast.error(result.error)
      toast.success(option.quick ? "Rider booked. Keep the parcel ready for pickup." : "Courier booked. Print the label and stick it on the parcel.")
      router.refresh()
    })

  const setSize = (key: keyof typeof parcel) => (e: React.ChangeEvent<HTMLInputElement>) => setParcel((p) => ({ ...p, [key]: e.target.value }))
  const picked = quote ? quote.options.filter((o) => tagsOf(quote.picks, o.key).length > 0) : []
  const shown = quote ? (showAll ? quote.options : picked) : []

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      {!quote ? (
        <p className="text-muted-foreground">{pending ? "Asking Shiprocket for prices…" : "No prices yet."}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {parcel.weightKg} kg · {parcel.lengthCm}×{parcel.breadthCm}×{parcel.heightCm} cm{place.city ? ` · to ${place.city}, ${place.state}` : ""}
          </p>
          <div className="grid gap-2">
            {shown.map((o) => {
              const tags = tagsOf(quote.picks, o.key)
              return (
                <button
                  key={o.key}
                  type="button"
                  aria-pressed={o.key === chosen}
                  onClick={() => setChosen(o.key)}
                  className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-left transition-colors", o.key === chosen ? "border-primary bg-primary/5" : "hover:bg-muted")}
                >
                  <span className="grid gap-0.5">
                    <span className="flex flex-wrap items-center gap-1.5 font-medium">
                      {o.name}
                      {tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
                    </span>
                    <span className="text-xs text-muted-foreground">{o.quick ? "Same day" : "Courier"}{o.days ? ` · ${o.quick ? o.days : `by ${o.days}`}` : ""}</span>
                  </span>
                  <span className="font-semibold tabular-nums">₹{o.rate}</span>
                </button>
              )
            })}
          </div>
          {quote.options.length > picked.length ? (
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show fewer" : `All ${quote.options.length} options`}
            </Button>
          ) : null}
          {quote.quickNote ? <p className="text-xs text-muted-foreground">{quote.quickNote}</p> : null}
          {quote.previewOnly ? (
            <p className="text-xs text-destructive">Prices from your shop&apos;s pin ({quote.pickupPincode}). To book, switch on a pickup address in Shiprocket and choose it in Settings → Shipping.</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {option ? `₹${option.rate} comes from your Shiprocket wallet. ` : ""}
            {cod ? `The courier collects ₹${total.toLocaleString("en-IN")} in cash.` : "Paid already, so the courier collects nothing."}
          </p>
        </>
      )}
      {editing ? (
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
          <Field>
            <FieldLabel htmlFor="ship-city">City</FieldLabel>
            <Input id="ship-city" value={place.city} onChange={(e) => setPlace((p) => ({ ...p, city: e.target.value }))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ship-state">State</FieldLabel>
            <Input id="ship-state" value={place.state} onChange={(e) => setPlace((p) => ({ ...p, state: e.target.value }))} />
          </Field>
          <Button type="button" variant="outline" size="sm" className="w-fit self-end" disabled={pending} onClick={() => check(parcel)}>Update prices</Button>
        </FieldGroup>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {quote ? (
          <Button type="button" size="sm" disabled={pending || !option || quote.previewOnly} onClick={book}>
            {option ? `Book ${option.name} · ₹${option.rate}` : "Choose an option"}
          </Button>
        ) : null}
        {!editing ? <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setEditing(true)}>Change parcel</Button> : null}
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>
      </div>
    </div>
  )
}

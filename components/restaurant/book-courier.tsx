"use client"

import { DeliveryBox01Icon, Flag01Icon, Location01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useId, useState, useTransition } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { type CourierOrder, type QuoteFailure, quoteShipment, setDeliveryAddress, shipOrder, type ShipQuote } from "@/lib/shipping/actions"
import type { Parcel, Picks, ShipOption } from "@/lib/shipping/parcel"
import { toast } from "@/lib/toast"

const TAGS: [keyof Picks, string][] = [["usual", "Your usual"], ["cheapest", "Cheapest"], ["fastest", "Fastest"]]
const tagsOf = (picks: Picks, key: string) => TAGS.filter(([k]) => picks[k] === key).map(([, label]) => label)
const text = (p: Parcel) => ({ weightKg: String(p.weightKg), lengthCm: String(p.lengthCm), breadthCm: String(p.breadthCm), heightCm: String(p.heightCm) })
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`
const whenOf = (o: ShipOption) => (o.quick ? (o.days ? `Same day, ${o.days}` : "Same day") : o.days ? `Arrives by ${o.days}` : "Courier")

/** The button on an order that opens the full-page courier booking. */
export function BookCourierButton({ orderId, onOwnStaff, children, size = "sm", variant = "outline", className = "w-fit" }: { orderId: string; onOwnStaff?: OwnStaff; children?: React.ReactNode; size?: "sm" | "lg"; variant?: "default" | "outline"; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        {children ?? (
          <>
            <HugeiconsIcon icon={DeliveryBox01Icon} strokeWidth={2} data-icon="inline-start" />
            Book courier
          </>
        )}
      </Button>
      <BookCourierDialog orderId={orderId} open={open} onOpenChange={setOpen} onOwnStaff={onOwnStaff} />
    </>
  )
}

/** Sends the order out with the shop's own staff: a server action (order panel) or the board's own move, which reports itself. */
export type OwnStaff = () => Promise<{ ok: true } | { ok: false; error: string }> | void

/**
 * Booking a courier for one order, on a page of its own: where it goes from and to, and the package, on the left; how it goes
 * and what it costs, with one button, on the right (stacked on a phone). Prices are asked for as soon as it opens, and the
 * cheapest (or the shop's usual) is already chosen.
 */
export function BookCourierDialog({ orderId, open, onOpenChange, onOwnStaff }: { orderId: string; open: boolean; onOpenChange: (open: boolean) => void; /** When given, the page opens on marking the order out for delivery, with an Own staff tab beside Courier. */ onOwnStaff?: OwnStaff }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Drawn even when it opens from a docked order panel (a dialog too), where the built-in backdrop is left out. */}
      <DialogPortal>
        <DialogOverlay forceRender className="z-[60]" />
      </DialogPortal>
      <DialogContent data-full-page="" className="z-[60] flex h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(80rem,calc(100vw-3rem))]">
        {/* Keyed by order, so another order starts clean. */}
        {open ? <Booking key={orderId} orderId={orderId} onDone={() => onOpenChange(false)} onOwnStaff={onOwnStaff} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function Booking({ orderId, onDone, onOwnStaff }: { orderId: string; onDone: () => void; onOwnStaff?: OwnStaff }) {
  const router = useRouter()
  const [tab, setTab] = useState<"courier" | "staff">("courier")
  const [sending, startSend] = useTransition()
  const sendOwn = () =>
    onOwnStaff &&
    startSend(async () => {
      setError(null)
      const result = await onOwnStaff()
      if (result && !result.ok) return void setError(result.error)
      // The board reports its own move; the order panel's action does not.
      if (result) toast.success("Sent out with your own staff")
      onDone()
      router.refresh()
    })
  const ids = useId()
  const [quote, setQuote] = useState<ShipQuote | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Shown even when there are no prices, with what the shop can fill in on the spot.
  const [known, setKnown] = useState<CourierOrder | null>(null)
  const [needs, setNeeds] = useState<QuoteFailure["needs"]>(undefined)
  const [fill, setFill] = useState({ pincode: "", address: "" })
  const [chosen, setChosen] = useState<string | null>(null)
  const [parcel, setParcel] = useState<ReturnType<typeof text> | null>(null)
  const [place, setPlace] = useState({ city: "", state: "" })
  const [editing, setEditing] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [checking, startCheck] = useTransition()
  const [booking, startBook] = useTransition()

  const check = (size?: ReturnType<typeof text>) =>
    startCheck(async () => {
      setError(null)
      const result = await quoteShipment(orderId, size)
      if (!result.ok) {
        setError(result.error)
        if ("order" in result && result.order) setKnown(result.order)
        setNeeds("needs" in result ? result.needs : undefined)
        return
      }
      const q = result.quote
      setKnown(q.order)
      setNeeds(undefined)
      setQuote(q)
      setParcel(text(q.parcel))
      setChosen(q.picks.usual ?? q.picks.cheapest)
      setPlace({ city: q.city, state: q.state })
      setEditing(false)
      setShowAll(false)
    })

  // Priced the moment it opens.
  useEffect(() => {
    check()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const option = quote?.options.find((o) => o.key === chosen) ?? null
  const busy = checking || booking
  const book = () =>
    option &&
    parcel &&
    startBook(async () => {
      setError(null)
      const result = await shipOrder(orderId, { ...parcel, ...place, quick: option.quick, courierId: option.courierId ?? undefined, name: option.name })
      if (!result.ok) return void setError(result.error)
      toast.success(option.quick ? "Rider booked. Keep the parcel ready for pickup." : "Courier booked. Print the label and stick it on the parcel.")
      onDone()
      router.refresh()
    })

  const top = quote ? quote.options.filter((o) => tagsOf(quote.picks, o.key).length > 0) : []
  const shown = quote ? (showAll ? quote.options : [...top, ...(option && !top.includes(option) ? [option] : [])]) : []
  const riders = shown.filter((o) => o.quick)
  const couriers = shown.filter((o) => !o.quick)
  const setSize = (key: keyof ReturnType<typeof text>) => (e: React.ChangeEvent<HTMLInputElement>) => setParcel((p) => (p ? { ...p, [key]: e.target.value } : p))
  const o = quote?.order ?? known
  const saveAddress = () =>
    startCheck(async () => {
      setError(null)
      const saved = await setDeliveryAddress(orderId, { pincode: fill.pincode, address: needs === "address" ? fill.address : undefined })
      if (!saved.ok) return void setError(saved.error)
      toast.success("Address saved on the order.")
      check(parcel ?? undefined)
    })

  const choice = (opt: ShipOption) => {
    const tags = tagsOf(quote!.picks, opt.key)
    return (
      <FieldLabel key={opt.key} htmlFor={`${ids}-${opt.key}`}>
        <Field orientation="horizontal">
          <RadioGroupItem value={opt.key} id={`${ids}-${opt.key}`} />
          <FieldContent>
            <FieldTitle>
              {opt.quick ? "Same-day rider" : opt.name}
              {tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
            </FieldTitle>
            <FieldDescription>{whenOf(opt)}{opt.quick ? ` · ${opt.name}` : ""}</FieldDescription>
          </FieldContent>
          <span className="text-base font-semibold tabular-nums">₹{opt.rate}</span>
        </Field>
      </FieldLabel>
    )
  }

  const courierPane = (
    <>

          {error ? (
            <Alert variant="destructive">
              <AlertTitle>{needs === "pincode" ? "Pincode needed" : needs ? "Address needed" : quote ? "That did not work" : "Could not get prices"}</AlertTitle>
              <AlertDescription>
                <p>{error}</p>
                {!quote && !needs && !/pin \(|Settings/.test(error) ? (
                  <div className="mt-2">
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => check()}>Try again</Button>
                  </div>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {!quote && checking ? (
            <div className="grid gap-2" aria-hidden>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : null}

          {quote ? (
            <FieldSet>
              <FieldLegend variant="label">How should it go?</FieldLegend>
              <RadioGroup value={chosen} onValueChange={(v) => setChosen(String(v))} disabled={busy}>
                {riders.length > 0 ? <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Same day</p> : null}
                {riders.map(choice)}
                {riders.length > 0 && couriers.length > 0 ? <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Courier</p> : null}
                {couriers.map(choice)}
              </RadioGroup>
              {quote.options.length > shown.length || showAll ? (
                <Button type="button" variant="ghost" size="sm" className="w-fit" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `See all ${quote.options.length} options`}
                </Button>
              ) : null}
              {quote.quickNote ? <FieldDescription>{quote.quickNote}</FieldDescription> : null}
            </FieldSet>
          ) : null}

          {quote && option ? (
            <dl className="grid gap-2 rounded-xl bg-background p-4">
              <div className="flex justify-between gap-2">
                <dt>{option.quick ? "Rider charge" : "Delivery charge"}{!option.quick ? <span className="block text-xs text-muted-foreground">By weight ({option.name.match(/\d+(\.\d+)?\s?k?g/i)?.[0] ?? `${parcel?.weightKg} kg`}) and zone, not distance</span> : null}</dt>
                <dd className="tabular-nums">₹{option.rate - (option.codFee ?? 0)}</dd>
              </div>
              {option.codFee ? (
                <div className="flex justify-between gap-2">
                  <dt>Cash on delivery fee<span className="block text-xs text-muted-foreground">Shiprocket&apos;s share of the {rupees(o?.total ?? 0)} collected</span></dt>
                  <dd className="tabular-nums">₹{option.codFee}</dd>
                </div>
              ) : null}
              {o?.cod ? (
                <div className="flex justify-between gap-2 text-muted-foreground">
                  <dt>Courier collects from {o.name}</dt>
                  <dd className="tabular-nums">{rupees(o.total)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2 border-t pt-2 font-semibold">
                <dt>From your Shiprocket wallet</dt>
                <dd className="tabular-nums">₹{option.rate}</dd>
              </div>
            </dl>
          ) : null}

          {quote?.previewOnly ? (
            <Alert variant="destructive">
              <AlertTitle>Choose a pickup address to book</AlertTitle>
              <AlertDescription>These prices are from your shop&apos;s pin ({quote.pickupPincode}). Choose where couriers collect from in <Link className="underline" href="/settings/shipping">Settings → Shipping</Link>.</AlertDescription>
            </Alert>
          ) : null}

          {quote ? (
            <div className="sticky bottom-0 mt-auto flex flex-wrap items-center justify-between gap-3 border-t bg-muted pt-4">
              <p className="text-xl font-semibold tabular-nums">{option ? `₹${option.rate}` : "—"}</p>
              <Button type="button" disabled={busy || !option || quote.previewOnly} onClick={book}>
                {booking ? "Booking…" : option ? `Book ${option.quick ? "rider" : "courier"}` : "Choose an option"}
              </Button>
            </div>
          ) : null}
    </>
  )

  // Own staff: nothing is booked or charged; the shop's own people carry it.
  const staffPane = (
    <>
      {error && tab === "staff" ? (
        <Alert variant="destructive">
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid gap-2 rounded-xl bg-background p-4">
        <p className="font-medium">Your own staff take this {o?.cod ? "order and collect the cash" : "order"}</p>
        <p className="text-muted-foreground">No courier is booked and nothing comes from your Shiprocket wallet. The customer sees it as out for delivery.</p>
      </div>
      {o ? (
        <dl className="grid gap-2 rounded-xl bg-background p-4">
          <div className="flex justify-between gap-2">
            <dt>Deliver to</dt>
            <dd className="text-right">{o.name.replace(/^\W+$/, "") || "The customer"}</dd>
          </div>
          <div className="flex justify-between gap-2 border-t pt-2 font-semibold">
            <dt>{o.cod ? "Collect in cash" : "To collect"}</dt>
            <dd className="tabular-nums">{o.cod ? rupees(o.total) : "Nothing, paid online"}</dd>
          </div>
        </dl>
      ) : null}
      <div className="sticky bottom-0 mt-auto flex flex-wrap items-center justify-end gap-3 border-t bg-muted pt-4">
        <Button type="button" disabled={busy || sending} onClick={sendOwn}>
          {sending ? "Sending out…" : "Send out with own staff"}
        </Button>
      </div>
    </>
  )

  return (
    <>
      <DialogHeader className="border-b p-5">
        <DialogTitle>Book courier{o ? ` · Order ${o.code}` : ""}</DialogTitle>
        <DialogDescription>Prices from your own Shiprocket account. The charge is paid from your Shiprocket wallet.</DialogDescription>
      </DialogHeader>

      <p role="status" aria-live="polite" className="sr-only">
        {checking ? "Getting prices from Shiprocket" : booking ? "Booking" : quote ? `${quote.options.length} delivery options` : ""}
      </p>

      <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_400px]" aria-busy={busy}>
        {/* Left: the trip and the package */}
        <div className="grid content-start gap-6 p-5">
          <section className="grid gap-3" aria-labelledby={`${ids}-trip`}>
            <h3 id={`${ids}-trip`} className="text-base font-semibold">Delivery details</h3>
            <ol className="grid gap-3">
              <li className="flex gap-3 rounded-xl border p-4">
                <HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <div className="grid min-w-0 flex-1 gap-1">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Pickup</p>
                  {quote ? (
                    <>
                      <p className="font-medium">{quote.pickupName}</p>
                      {quote.pickupAddress ? <p className="text-muted-foreground">{quote.pickupAddress}</p> : null}
                      <Link href="/settings/shipping" className="w-fit text-xs underline">Change pickup address</Link>
                    </>
                  ) : checking ? (
                    <Skeleton className="h-10 w-64" />
                  ) : (
                    <p className="text-muted-foreground">Shown with the prices.</p>
                  )}
                </div>
              </li>
              <li className="flex gap-3 rounded-xl border p-4">
                <HugeiconsIcon icon={Flag01Icon} strokeWidth={2} className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <div className="grid min-w-0 flex-1 gap-1">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Drop</p>
                  {o ? (
                    <>
                      <p className="font-medium">{o.name} · <a className="underline" href={`tel:${o.phone}`}>{o.phone}</a></p>
                      <p className="text-muted-foreground">{(o.pincode && !o.address.includes(o.pincode) ? `${o.address} · ${o.pincode}` : o.address) || "No address on this order"}</p>
                      {quote && place.city ? <p className="text-xs text-muted-foreground">Shiprocket city: {place.city}, {place.state}</p> : null}
                      {needs ? (
                        <FieldGroup className="mt-2 grid gap-3 border-t pt-3">
                          {needs === "address" ? (
                            <Field>
                              <FieldLabel htmlFor={`${ids}-addr`}>Delivery address</FieldLabel>
                              <Textarea id={`${ids}-addr`} rows={2} value={fill.address} onChange={(e) => setFill((f) => ({ ...f, address: e.target.value }))} />
                            </Field>
                          ) : null}
                          <Field>
                            <FieldLabel htmlFor={`${ids}-pin`}>Customer&apos;s pincode</FieldLabel>
                            <Input id={`${ids}-pin`} inputMode="numeric" autoComplete="postal-code" maxLength={6} className="max-w-40" value={fill.pincode} onChange={(e) => setFill((f) => ({ ...f, pincode: e.target.value.replace(/\D/g, "") }))} />
                            <FieldDescription>Saved on the order, then prices are fetched again.</FieldDescription>
                          </Field>
                          <Button type="button" size="sm" className="w-fit" disabled={busy || fill.pincode.length !== 6} onClick={saveAddress}>
                            {checking ? "Getting prices…" : "Save and get prices"}
                          </Button>
                        </FieldGroup>
                      ) : null}
                    </>
                  ) : (
                    <Skeleton className="h-10 w-64" />
                  )}
                </div>
              </li>
            </ol>
          </section>

          <section className="grid gap-3" aria-labelledby={`${ids}-pkg`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`${ids}-pkg`} className="text-base font-semibold">Package details</h3>
              {quote && !editing ? <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>Change package</Button> : null}
            </div>
            {o ? (
              <div className="grid gap-3 rounded-xl border p-4">
                <ul className="grid gap-1">
                  {o.items.map((i, n) => <li key={n}>{i.qty} × {i.name}</li>)}
                </ul>
                <dl className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-3">
                  {parcel ? (
                    <>
                      <div>
                        <dt className="text-xs text-muted-foreground">Weight</dt>
                        <dd className="font-medium">{parcel.weightKg} kg</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Box</dt>
                        <dd className="font-medium">{parcel.lengthCm} × {parcel.breadthCm} × {parcel.heightCm} cm</dd>
                      </div>
                    </>
                  ) : null}
                  <div>
                    <dt className="text-xs text-muted-foreground">Package value</dt>
                    <dd className="font-medium">{rupees(o.total)}</dd>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <dt className="text-xs text-muted-foreground">Payment</dt>
                    <dd className="font-medium">{o.cod ? `Cash on delivery: the courier collects ${rupees(o.total)}` : "Paid online: the courier collects nothing"}</dd>
                  </div>
                </dl>
                {editing && parcel ? (
                  <FieldGroup className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-4">
                    <Field>
                      <FieldLabel htmlFor={`${ids}-w`}>Weight (kg)</FieldLabel>
                      <Input id={`${ids}-w`} inputMode="decimal" value={parcel.weightKg} onChange={setSize("weightKg")} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-l`}>Length (cm)</FieldLabel>
                      <Input id={`${ids}-l`} inputMode="decimal" value={parcel.lengthCm} onChange={setSize("lengthCm")} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-b`}>Width (cm)</FieldLabel>
                      <Input id={`${ids}-b`} inputMode="decimal" value={parcel.breadthCm} onChange={setSize("breadthCm")} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-h`}>Height (cm)</FieldLabel>
                      <Input id={`${ids}-h`} inputMode="decimal" value={parcel.heightCm} onChange={setSize("heightCm")} />
                    </Field>
                    <Field className="col-span-2">
                      <FieldLabel htmlFor={`${ids}-city`}>City</FieldLabel>
                      <Input id={`${ids}-city`} value={place.city} onChange={(e) => setPlace((p) => ({ ...p, city: e.target.value }))} />
                    </Field>
                    <Field className="col-span-2">
                      <FieldLabel htmlFor={`${ids}-state`}>State</FieldLabel>
                      <Input id={`${ids}-state`} value={place.state} onChange={(e) => setPlace((p) => ({ ...p, state: e.target.value }))} />
                    </Field>
                    <Button type="button" variant="outline" size="sm" className="w-fit" disabled={busy} onClick={() => check(parcel)}>Update prices</Button>
                  </FieldGroup>
                ) : null}
              </div>
            ) : checking ? (
              <Skeleton className="h-32 w-full" />
            ) : null}
          </section>
        </div>

        {/* Right: how it goes, what it costs, one button */}
        <aside className="flex flex-col gap-4 border-t bg-muted p-5 md:border-t-0 md:border-l" aria-label="Checkout">
          {onOwnStaff ? (
            <Tabs value={tab} onValueChange={(v) => setTab(v === "staff" ? "staff" : "courier")} className="flex flex-1 flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="courier">Courier</TabsTrigger>
                  <TabsTrigger value="staff">Own staff</TabsTrigger>
                </TabsList>
                {quote?.distanceKm ? <Badge variant="secondary">About {quote.distanceKm} km</Badge> : null}
              </div>
              <TabsContent value="courier" className="flex flex-1 flex-col gap-4">
                {courierPane}
              </TabsContent>
              <TabsContent value="staff" className="flex flex-1 flex-col gap-4">
                {staffPane}
              </TabsContent>
            </Tabs>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">Checkout</h3>
                {quote?.distanceKm ? <Badge variant="secondary">About {quote.distanceKm} km</Badge> : null}
              </div>
              {courierPane}
            </>
          )}
        </aside>
      </div>
    </>
  )
}

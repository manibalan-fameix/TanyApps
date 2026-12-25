"use client"

import { ArrowDown01Icon, CheckListIcon, DeliveryBox01Icon, DeliveryTruck01Icon, Location01Icon, Motorbike01Icon, Note01Icon, PencilEdit02Icon, RefreshIcon, SentIcon, Store01Icon, Tick02Icon, UserIcon, Wallet01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useId, useState, useTransition } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  type CourierOrder,
  type QuoteFailure,
  quoteShipment,
  setDeliveryAddress,
  shipOrder,
  type ShipQuote,
} from "@/lib/shipping/actions"
import {
  chargeableKg,
  embedView,
  type Parcel,
  type Picks,
  type ShipOption,
  volumetricKg,
} from "@/lib/shipping/parcel"
import { toast } from "@/lib/toast"

// Its own key, allowed only the free Maps Embed API (see .env.example).
const EMBED_KEY = process.env.NEXT_PUBLIC_GOOGLE_EMBED_KEY ?? ""

/** Centre and zoom for the route map, so both pins show below the strip that is cropped off, and one route only. */
function embedQuery(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
) {
  const v = embedView(from, to)
  // A waypoint on the drop itself: Google offers no alternative routes when a trip has a waypoint, so the map
  // draws one road instead of two or three.
  return `waypoints=${to.lat},${to.lng}&center=${v.lat},${v.lng}&zoom=${v.zoom}`
}

/**
 * One numbered step of the courier page (1 deliver to, 2 package), each on its own card.
 */
function Step({
  n,
  id,
  title,
  action,
  children,
}: {
  n: number
  id: string
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <li
      className="grid grid-cols-[1.75rem_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-3 rounded-xl border bg-card p-5"
      aria-labelledby={id}
    >
      <span
        aria-hidden
        className="flex size-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground tabular-nums"
      >
        {n}
      </span>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-base font-semibold">
          <span className="sr-only">Step {n}: </span>
          {title}
        </h3>
        {action}
      </div>
      <div className="col-start-2 mt-3 grid min-w-0 gap-3">{children}</div>
    </li>
  )
}

const TAGS: [keyof Picks, string][] = [
  ["usual", "Your usual"],
  ["cheapest", "Cheapest"],
  ["fastest", "Fastest"],
]
const tagsOf = (picks: Picks, key: string) =>
  TAGS.filter(([k]) => picks[k] === key).map(([, label]) => label)
const text = (p: Parcel) => ({
  weightKg: String(p.weightKg),
  lengthCm: String(p.lengthCm),
  breadthCm: String(p.breadthCm),
  heightCm: String(p.heightCm),
})
/** The shop's own Shiprocket wallet page: its balance, with the + beside it in Shiprocket's top bar to recharge. */
// The checkout sits on grey, so its tabs swap colours: a white track with the open tab grey, or the track would vanish.
const ON_GREY =
  "bg-background [&>[data-active]]:bg-muted dark:[&>[data-active]]:bg-muted"
const WALLET_URL =
  "https://app.shiprocket.in/seller/wallet-transactions/recharge-history"
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`
const whenOf = (o: ShipOption) =>
  o.quick
    ? o.days
      ? `Same day, ${o.days}`
      : "Same day"
    : o.days
      ? `Arrives by ${o.days}`
      : "Courier"

/** The button on an order that opens the full-page courier booking. */
export function BookCourierButton({
  orderId,
  onOwnStaff,
  children,
  size = "sm",
  variant = "outline",
  className = "w-fit",
}: {
  orderId: string
  onOwnStaff?: OwnStaff
  children?: React.ReactNode
  size?: "sm" | "lg"
  variant?: "default" | "outline"
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        onClick={() => setOpen(true)}
      >
        {children ?? (
          <>
            <HugeiconsIcon
              icon={DeliveryBox01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Book courier
          </>
        )}
      </Button>
      <BookCourierDialog
        orderId={orderId}
        open={open}
        onOpenChange={setOpen}
        onOwnStaff={onOwnStaff}
      />
    </>
  )
}

/** Sends the order out with the shop's own staff: a server action (order panel) or the board's own move, which reports itself. */
export type OwnStaff = () => Promise<
  { ok: true } | { ok: false; error: string }
> | void

/**
 * Booking a courier for one order, on a page of its own: where it goes from and to, and the package, on the left; how it goes
 * and what it costs, with one button, on the right (stacked on a phone). Prices are asked for as soon as it opens, and the
 * cheapest (or the shop's usual) is already chosen.
 */
export function BookCourierDialog({
  orderId,
  open,
  onOpenChange,
  onOwnStaff,
}: {
  orderId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** When given, the page opens on marking the order out for delivery, with an Own staff tab beside Courier. */ onOwnStaff?: OwnStaff
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Drawn even when it opens from a docked order panel (a dialog too), where the built-in backdrop is left out. */}
      <DialogPortal>
        <DialogOverlay forceRender className="z-[60]" />
      </DialogPortal>
      <DialogContent
        data-full-page=""
        className="z-[60] flex h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(80rem,calc(100vw-3rem))]"
      >
        {/* Keyed by order, so another order starts clean. */}
        {open ? (
          <Booking
            key={orderId}
            orderId={orderId}
            onDone={() => onOpenChange(false)}
            onOwnStaff={onOwnStaff}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function Booking({
  orderId,
  onDone,
  onOwnStaff,
}: {
  orderId: string
  onDone: () => void
  onOwnStaff?: OwnStaff
}) {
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
  // Which tab of the checkout is open: same-day riders or couriers. Opens where the suggested option is.
  const [way, setWay] = useState<"quick" | "courier">("courier")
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
      const pick = q.picks.usual ?? q.picks.cheapest
      setChosen(pick)
      setWay(q.options.find((x) => x.key === pick)?.quick ? "quick" : "courier")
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
      const result = await shipOrder(orderId, {
        ...parcel,
        ...place,
        quick: option.quick,
        courierId: option.courierId ?? undefined,
        name: option.name,
      })
      if (!result.ok) return void setError(result.error)
      toast.success(
        option.quick
          ? "Rider booked. Keep the parcel ready for pickup."
          : "Courier booked. Print the label and stick it on the parcel."
      )
      onDone()
      router.refresh()
    })

  const top = quote
    ? quote.options.filter((o) => tagsOf(quote.picks, o.key).length > 0)
    : []
  // Riders always show, even one that cannot be chosen, so the shop sees what same-day would cost.
  const shown = quote
    ? showAll
      ? quote.options
      : quote.options.filter((o) => top.includes(o) || o === option || o.quick)
    : []
  const riders = shown.filter((o) => o.quick)
  const couriers = shown.filter((o) => !o.quick)
  // Switching tabs picks that tab's best option, so the price and Book button always match the open tab.
  const switchWay = (next: "quick" | "courier") => {
    setWay(next)
    if (!quote) return
    const pool = quote.options.filter((x) => x.quick === (next === "quick"))
    const keys = [quote.picks.usual, quote.picks.cheapest, quote.picks.fastest]
    const best =
      pool.find((x) => keys.includes(x.key) && !x.unavailable) ??
      pool.find((x) => !x.unavailable)
    setChosen(best?.key ?? null)
  }
  const setSize =
    (key: keyof ReturnType<typeof text>) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setParcel((p) => (p ? { ...p, [key]: e.target.value } : p))
  const o = quote?.order ?? known
  const pieces = o ? o.items.reduce((n, i) => n + i.qty, 0) : 0
  // The box as numbers, for its size weight; null while a size being typed is not a number yet.
  const box = parcel
    ? {
        weightKg: Number(parcel.weightKg),
        lengthCm: Number(parcel.lengthCm),
        breadthCm: Number(parcel.breadthCm),
        heightCm: Number(parcel.heightCm),
      }
    : null
  const boxOk =
    box && Object.values(box).every((n) => Number.isFinite(n) && n > 0)
  const saveAddress = () =>
    startCheck(async () => {
      setError(null)
      const saved = await setDeliveryAddress(orderId, {
        pincode: fill.pincode,
        address: needs === "address" ? fill.address : undefined,
      })
      if (!saved.ok) return void setError(saved.error)
      toast.success("Address saved on the order.")
      check(parcel ?? undefined)
    })

  const choice = (opt: ShipOption) => {
    const tags = tagsOf(quote!.picks, opt.key)
    return (
      <FieldLabel key={opt.key} htmlFor={`${ids}-${opt.key}`}>
        <Field orientation="horizontal">
          <RadioGroupItem
            value={opt.key}
            id={`${ids}-${opt.key}`}
            disabled={Boolean(opt.unavailable)}
          />
          <FieldContent>
            <FieldTitle>
              {opt.quick ? "Same-day rider" : opt.name}
              {tags.map((t) => (
                <Badge key={t} variant="secondary">
                  {t}
                </Badge>
              ))}
            </FieldTitle>
            <FieldDescription>
              {whenOf(opt)}
              {opt.quick ? ` · ${opt.name}` : ""}
              {opt.unavailable ? (
                <span className="block text-destructive">
                  {opt.unavailable}
                </span>
              ) : null}
            </FieldDescription>
          </FieldContent>
          <span className="text-base font-semibold tabular-nums">
            ₹{opt.rate}
          </span>
        </Field>
      </FieldLabel>
    )
  }

  // The Shiprocket wallet pays for every booking, so its balance sits above the Book button.
  const walletTag =
    quote?.wallet != null ? (
      <div className="flex basis-full items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <HugeiconsIcon icon={Wallet01Icon} className="size-4" />
          Shiprocket wallet
          <span className="font-medium text-foreground tabular-nums">
            {rupees(quote.wallet)}
          </span>
        </span>
        <Button
          variant="link"
          size="sm"
          render={
            <a href={WALLET_URL} target="_blank" rel="noopener noreferrer" />
          }
          nativeButton={false}
        >
          Recharge
        </Button>
      </div>
    ) : null
  const short = Boolean(
    option && quote?.wallet != null && quote.wallet < option.rate
  )
  const courierPane = (
    <>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>
            {needs === "pincode"
              ? "Pincode needed"
              : needs
                ? "Address needed"
                : quote
                  ? "That did not work"
                  : "Could not get prices"}
          </AlertTitle>
          <AlertDescription>
            <p>{error}</p>
            {!quote && !needs && !/pin \(|Settings/.test(error) ? (
              <div className="mt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => check()}
                ><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />
                  Try again
                </Button>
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
          <Tabs
            value={way}
            onValueChange={(v) =>
              switchWay(v === "quick" ? "quick" : "courier")
            }
          >
            <TabsList className={`w-full ${ON_GREY}`}>
              <TabsTrigger value="quick">
                <HugeiconsIcon icon={Motorbike01Icon} />
                Same day
              </TabsTrigger>
              <TabsTrigger value="courier">
                <HugeiconsIcon icon={DeliveryTruck01Icon} />
                Courier
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <RadioGroup
            aria-label="How should it go?"
            value={chosen}
            onValueChange={(v) => setChosen(String(v))}
            disabled={busy}
          >
            {(way === "quick" ? riders : couriers).map(choice)}
          </RadioGroup>
          {way === "quick" && (quote.quickNote || riders.length === 0) ? (
            <FieldDescription>
              {quote.quickNote ?? "No same-day rider for this address."}
            </FieldDescription>
          ) : null}
          {way === "courier" && couriers.length === 0 ? (
            <FieldDescription>No courier for this parcel.</FieldDescription>
          ) : null}
          {way === "courier" &&
          (quote.options.filter((x) => !x.quick).length > couriers.length ||
            showAll) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-fit"
              aria-expanded={showAll}
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll
                ? "Show fewer"
                : `See all ${quote.options.filter((x) => !x.quick).length} couriers`}
            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" /></Button>
          ) : null}
        </FieldSet>
      ) : null}

      {quote && option ? (
        <dl className="grid gap-2 rounded-xl bg-background p-4">
          <div className="flex justify-between gap-2">
            <dt>
              {option.quick ? "Rider charge" : "Delivery charge"}
              {!option.quick ? (
                <span className="block text-xs text-muted-foreground">
                  By weight (
                  {option.name.match(/\d+(\.\d+)?\s?k?g/i)?.[0] ??
                    `${parcel?.weightKg} kg`}
                  ) and zone, not distance
                </span>
              ) : null}
            </dt>
            <dd className="tabular-nums">
              ₹{option.rate - (option.codFee ?? 0)}
            </dd>
          </div>
          {option.codFee ? (
            <div className="flex justify-between gap-2">
              <dt>
                Cash on delivery fee
                <span className="block text-xs text-muted-foreground">
                  Shiprocket&apos;s share of the {rupees(o?.total ?? 0)}{" "}
                  collected
                </span>
              </dt>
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
          {quote.wallet != null && !short ? (
            <div className="flex justify-between gap-2 text-muted-foreground">
              <dt>Left in the wallet after booking</dt>
              <dd className="tabular-nums">
                {rupees(quote.wallet - option.rate)}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {short && quote?.wallet != null && option ? (
        <Alert variant="destructive">
          <AlertTitle>Not enough in your Shiprocket wallet</AlertTitle>
          <AlertDescription>
            This booking needs ₹{option.rate} and the wallet has{" "}
            {rupees(quote.wallet)}.{" "}
            <a
              className="underline"
              href={WALLET_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Recharge it in Shiprocket
            </a>
            , then check the prices again.
          </AlertDescription>
        </Alert>
      ) : null}

      {quote?.previewOnly ? (
        <Alert variant="destructive">
          <AlertTitle>Choose a pickup address to book</AlertTitle>
          <AlertDescription>
            These prices are from your shop&apos;s pin ({quote.pickupPincode}).
            Choose where couriers collect from in{" "}
            <Link className="underline" href="/settings/shipping">
              Settings → Shipping
            </Link>
            .
          </AlertDescription>
        </Alert>
      ) : null}

      {quote ? (
        <div className="sticky bottom-0 mt-auto flex flex-wrap items-center justify-between gap-3 border-t bg-muted pt-4">
          {walletTag}
          <p className="type-stat">
            {option ? `₹${option.rate}` : "—"}
          </p>
          <Button
            type="button"
            disabled={busy || !option || quote.previewOnly}
            onClick={book}
          ><HugeiconsIcon icon={CheckListIcon} strokeWidth={2} data-icon="inline-start" />
            {booking
              ? "Booking…"
              : option
                ? `Book ${option.quick ? "rider" : "courier"}`
                : "Choose an option"}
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
        <p className="font-medium">
          Your own staff take this{" "}
          {o?.cod ? "order and collect the cash" : "order"}
        </p>
        <p className="text-muted-foreground">
          No courier is booked and nothing comes from your Shiprocket wallet.
          The customer sees it as out for delivery.
        </p>
      </div>
      {o ? (
        <dl className="grid gap-2 rounded-xl bg-background p-4">
          <div className="flex justify-between gap-2">
            <dt>Deliver to</dt>
            <dd className="text-right">
              {o.name.replace(/^\W+$/, "") || "The customer"}
            </dd>
          </div>
          <div className="flex justify-between gap-2 border-t pt-2 font-semibold">
            <dt>{o.cod ? "Collect in cash" : "To collect"}</dt>
            <dd className="tabular-nums">
              {o.cod ? rupees(o.total) : "Nothing, paid online"}
            </dd>
          </div>
        </dl>
      ) : null}
      <div className="sticky bottom-0 mt-auto flex flex-wrap items-center justify-end gap-3 border-t bg-muted pt-4">
        <Button type="button" disabled={busy || sending} onClick={sendOwn}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />
          {sending ? "Sending out…" : "Send out with own staff"}
        </Button>
      </div>
    </>
  )

  return (
    <>
      <DialogHeader className="border-b p-5">
        <DialogTitle>Book courier{o ? ` · Order ${o.code}` : ""}</DialogTitle>
        <DialogDescription>
          Prices from your own Shiprocket account. The charge is paid from your
          Shiprocket wallet.
        </DialogDescription>
      </DialogHeader>

      <p role="status" aria-live="polite" className="sr-only">
        {checking
          ? "Getting prices from Shiprocket"
          : booking
            ? "Booking"
            : quote
              ? `${quote.options.length} delivery options`
              : ""}
      </p>

      <div
        className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_400px] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden"
        aria-busy={busy}
      >
        {/* Left: the customer and the package. From tablet width each side scrolls on its own, so the cards fill
            the visible height whatever the checkout column shows. */}
        <ol className="grid grid-rows-[1fr_auto] gap-4 bg-muted p-5 md:min-h-0 md:overflow-y-auto">
          <Step n={1} id={`${ids}-trip`} title="Customer information">
            {/* Who and where on the left, the map on the right (stacked on a narrow screen). */}
            <div
              className={
                quote?.map
                  ? "grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10"
                  : "grid gap-4"
              }
            >
              <div className="grid content-start gap-4">
                {o ? (
                  // The order's details as label and value, one per line.
                  <dl className="grid divide-y text-sm [&>div:first-child]:pt-0">
                    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-2.5">
                      <dt className="flex items-center gap-1.5 self-start text-muted-foreground">
                        <HugeiconsIcon
                          icon={UserIcon}
                          strokeWidth={2}
                          className="size-4 shrink-0"
                          aria-hidden
                        />
                        Customer
                      </dt>
                      <dd>
                        <span className="font-semibold">
                          {o.name.replace(/^\W+$/, "") || "The customer"}
                        </span>
                        {" · "}
                        <a
                          className="underline-offset-4 hover:underline"
                          href={`tel:${o.phone}`}
                        >
                          {o.phone}
                        </a>
                      </dd>
                    </div>
                    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-2.5">
                      <dt className="flex items-center gap-1.5 self-start text-muted-foreground">
                        <HugeiconsIcon
                          icon={Location01Icon}
                          strokeWidth={2}
                          className="size-4 shrink-0"
                          aria-hidden
                        />
                        Deliver to
                      </dt>
                      <dd>
                        {(o.pincode && !o.address.includes(o.pincode)
                          ? `${o.address} · ${o.pincode}`
                          : o.address) || "No address on this order"}
                      </dd>
                    </div>
                    {o.note ? (
                      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-2.5">
                        <dt className="flex items-center gap-1.5 self-start text-muted-foreground">
                          <HugeiconsIcon
                            icon={Note01Icon}
                            strokeWidth={2}
                            className="size-4 shrink-0"
                            aria-hidden
                          />
                          Note
                        </dt>
                        <dd>{o.note}</dd>
                      </div>
                    ) : null}
                    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-2.5">
                      <dt className="flex items-center gap-1.5 self-start text-muted-foreground">
                        <HugeiconsIcon
                          icon={Wallet01Icon}
                          strokeWidth={2}
                          className="size-4 shrink-0"
                          aria-hidden
                        />
                        Payment
                      </dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        {o.cod ? (
                          <>
                            <Badge variant="secondary">Cash on delivery</Badge>
                            Collect {rupees(o.total)}
                          </>
                        ) : (
                          <Badge variant="live">Paid online</Badge>
                        )}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-2.5">
                      <dt className="flex items-center gap-1.5 self-start text-muted-foreground">
                        <HugeiconsIcon
                          icon={Store01Icon}
                          strokeWidth={2}
                          className="size-4 shrink-0"
                          aria-hidden
                        />
                        Pickup
                      </dt>
                      <dd>
                        {quote ? (
                          <>
                            <span className="font-medium">
                              {quote.pickupName}
                            </span>
                            <span className="text-muted-foreground">
                              {quote.pickupAddress
                                ? `, ${quote.pickupAddress}`
                                : ""}
                            </span>{" "}
                            <Link
                              href="/settings/shipping"
                              className="whitespace-nowrap text-muted-foreground underline underline-offset-4"
                            >
                              Change
                            </Link>
                          </>
                        ) : checking ? (
                          <Skeleton className="h-4 w-56" />
                        ) : (
                          <span className="text-muted-foreground">
                            Shown with the prices.
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <Skeleton className="h-24 w-72" />
                )}
                {needs ? (
                  <FieldGroup className="grid gap-3 rounded-lg bg-muted p-4">
                    {needs === "address" ? (
                      <Field>
                        <FieldLabel htmlFor={`${ids}-addr`}>
                          Delivery address
                        </FieldLabel>
                        <Textarea
                          id={`${ids}-addr`}
                          rows={2}
                          value={fill.address}
                          onChange={(e) =>
                            setFill((f) => ({
                              ...f,
                              address: e.target.value,
                            }))
                          }
                        />
                      </Field>
                    ) : null}
                    <Field>
                      <FieldLabel htmlFor={`${ids}-pin`}>
                        Customer&apos;s pincode
                      </FieldLabel>
                      <Input
                        id={`${ids}-pin`}
                        inputMode="numeric"
                        autoComplete="postal-code"
                        maxLength={6}
                        className="max-w-40"
                        value={fill.pincode}
                        onChange={(e) =>
                          setFill((f) => ({
                            ...f,
                            pincode: e.target.value.replace(/\D/g, ""),
                          }))
                        }
                      />
                      <FieldDescription>
                        Saved on the order, then prices are fetched again.
                      </FieldDescription>
                    </Field>
                    <Button
                      type="button"
                      size="sm"
                      className="w-fit"
                      disabled={busy || fill.pincode.length !== 6}
                      onClick={saveAddress}
                    ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
                      {checking ? "Getting prices…" : "Save and get prices"}
                    </Button>
                  </FieldGroup>
                ) : null}
                {quote?.map?.approx ? (
                  <p className="rounded-lg bg-muted px-4 py-3 text-sm">
                    The drop pin is worked out from the address, so it is near
                    the customer, not at the door. For an exact pin, ask{" "}
                    {o?.name.replace(/^\W+$/, "") || "the customer"} to share
                    their location.
                  </p>
                ) : null}
              </div>
              {quote?.map ? (
                <figure className="flex flex-col">
                  {EMBED_KEY ? (
                    // Google's Maps Embed: free with no limit on loads (the interactive map is billed per load). View only.
                    // The embed always shows a from/to address card at the top and has no option to hide it, so the
                    // frame is taller than its box and shifted up to crop that card. Google's logo and terms at the
                    // bottom stay in view.
                    <div className="relative h-56 w-full overflow-hidden rounded-lg bg-muted [contain:paint] lg:h-auto lg:min-h-56 lg:flex-1">
                      <iframe
                        title="Map: the road from the pickup (A) to the drop (B)"
                        src={`https://www.google.com/maps/embed/v1/directions?key=${encodeURIComponent(EMBED_KEY)}&origin=${quote.map.from.lat},${quote.map.from.lng}&destination=${quote.map.to.lat},${quote.map.to.lng}&mode=driving&${embedQuery(quote.map.from, quote.map.to)}`}
                        loading="lazy"
                        className="absolute inset-x-0 -top-24 h-[calc(100%+6rem)] w-full"
                      />
                    </div>
                  ) : null}
                </figure>
              ) : null}
            </div>
          </Step>

          <Step
            n={2}
            id={`${ids}-pkg`}
            title="Package"
            action={
              quote && !editing ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditing(true)}
                ><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />
                  Change package
                </Button>
              ) : null
            }
          >
            {o ? (
              <>
                {/* Every line as ordered, like an order summary: photo, name, how many, and what it costs. */}
                <ul className="grid divide-y text-sm">
                  {o.items.map((i, n) => (
                    <li
                      key={n}
                      className="flex items-center gap-3 py-1.5 first:pt-0"
                    >
                      <div className="size-8 shrink-0 overflow-hidden rounded bg-muted">
                        {i.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={i.photo}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        ) : null}
                      </div>
                      <span className="min-w-0 flex-1 truncate">{i.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {i.qty} × {rupees(i.price)}
                      </span>
                      <span className="w-16 shrink-0 text-right font-medium tabular-nums">
                        {rupees(i.price * i.qty)}
                      </span>
                    </li>
                  ))}
                  <li className="mt-2 flex items-center justify-between gap-3 rounded-lg border-0 bg-primary/10 px-3 py-2">
                    <span className="text-muted-foreground">
                      {pieces} {pieces === 1 ? "piece" : "pieces"} in the box
                    </span>
                    <span className="font-semibold text-primary tabular-nums">
                      Order total {rupees(o.total)}
                    </span>
                  </li>
                </ul>

                {editing && parcel ? (
                  <FieldGroup className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field>
                      <FieldLabel htmlFor={`${ids}-w`}>Weight (kg)</FieldLabel>
                      <Input
                        id={`${ids}-w`}
                        inputMode="decimal"
                        value={parcel.weightKg}
                        onChange={setSize("weightKg")}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-l`}>Length (cm)</FieldLabel>
                      <Input
                        id={`${ids}-l`}
                        inputMode="decimal"
                        value={parcel.lengthCm}
                        onChange={setSize("lengthCm")}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-b`}>Width (cm)</FieldLabel>
                      <Input
                        id={`${ids}-b`}
                        inputMode="decimal"
                        value={parcel.breadthCm}
                        onChange={setSize("breadthCm")}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-h`}>Height (cm)</FieldLabel>
                      <Input
                        id={`${ids}-h`}
                        inputMode="decimal"
                        value={parcel.heightCm}
                        onChange={setSize("heightCm")}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-city`}>City</FieldLabel>
                      <Input
                        id={`${ids}-city`}
                        value={place.city}
                        onChange={(e) =>
                          setPlace((p) => ({ ...p, city: e.target.value }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${ids}-state`}>State</FieldLabel>
                      <Input
                        id={`${ids}-state`}
                        value={place.state}
                        onChange={(e) =>
                          setPlace((p) => ({ ...p, state: e.target.value }))
                        }
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-fit"
                      disabled={busy}
                      onClick={() => check(parcel)}
                    ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
                      Update prices
                    </Button>
                  </FieldGroup>
                ) : parcel ? (
                  <div className="grid gap-2 rounded-lg bg-muted p-4">
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Weight
                        </dt>
                        <dd className="font-medium tabular-nums">
                          {parcel.weightKg} kg
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Box (L × W × H)
                        </dt>
                        <dd className="font-medium tabular-nums">
                          {parcel.lengthCm} × {parcel.breadthCm} ×{" "}
                          {parcel.heightCm} cm
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Size weight
                        </dt>
                        <dd className="font-medium tabular-nums">
                          {boxOk ? `${volumetricKg(box)} kg` : "–"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Charged as
                        </dt>
                        <dd className="font-medium tabular-nums">
                          {boxOk ? `${chargeableKg(box)} kg` : "–"}
                        </dd>
                      </div>
                    </dl>
                    <p className="text-xs text-muted-foreground">
                      Couriers charge for the heavier of the real weight and the
                      size weight (L × W × H ÷ 5,000), rounded up to the next
                      half kilo.
                    </p>
                  </div>
                ) : null}
              </>
            ) : checking ? (
              <Skeleton className="h-24 w-full" />
            ) : null}
          </Step>
        </ol>

        {/* Right: how it goes, what it costs, one button */}
        <aside
          className="flex flex-col gap-4 border-t bg-muted p-5 md:min-h-0 md:overflow-y-auto md:border-t-0 md:border-l"
          aria-label="Checkout"
        >
          {onOwnStaff ? (
            <Tabs
              value={tab}
              onValueChange={(v) => setTab(v === "staff" ? "staff" : "courier")}
              className="flex flex-1 flex-col gap-4"
            >
              <TabsList className={ON_GREY}>
                <TabsTrigger value="courier">Courier</TabsTrigger>
                <TabsTrigger value="staff">Own staff</TabsTrigger>
              </TabsList>
              <TabsContent
                value="courier"
                className="flex flex-1 flex-col gap-4"
              >
                {courierPane}
              </TabsContent>
              <TabsContent value="staff" className="flex flex-1 flex-col gap-4">
                {staffPane}
              </TabsContent>
            </Tabs>
          ) : (
            courierPane
          )}
        </aside>
      </div>
    </>
  )
}

"use client"

import { ToggleChip } from "@/components/app/toggle-chip"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useState, useTransition } from "react"

import { BookingSheet, type EditableBooking } from "@/components/tables/booking-sheet"
import { Chairs } from "@/components/tables/seat-map"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { durationLabel } from "@/lib/experts/settings"
import { timeLabel } from "@/lib/experts/slots"
import { fetchLiveFloor, seatGuests, setTableBookingStatus } from "@/lib/tables/actions"
import { type LiveBooking, type LiveFloor, type LiveState, type LiveTable, liveTables, walkInEnd } from "@/lib/tables/live"
import { byArea, guestsLabel, seatsIn, tableNames } from "@/lib/tables/plan"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { Cancel01Icon, Logout03Icon, PencilEdit02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const REFRESH_MS = 15_000

const STATE_LABEL: Record<LiveState, string> = { free: "Free", booked: "Booked", seated: "Seated" }
const BOX: Record<LiveState, string> = {
  free: "border-foreground/60 bg-background",
  booked: "border-dashed border-primary bg-primary/10",
  seated: "border-primary bg-primary text-primary-foreground",
}
const CHAIR: Record<LiveState, string> = { free: "bg-muted-foreground/35", booked: "bg-primary/35", seated: "bg-primary" }

const seatsLabel = (n: number) => `${n} ${n === 1 ? "seat" : "seats"}`
const minutes = (ms: number) => durationLabel(Math.max(1, Math.round(ms / 60_000)))

/** The one line that matters about a table now: until when, or since when. */
function timing({ state, booking, next }: LiveTable, now: number): string {
  if (state === "free" || !booking) return next ? `Until ${timeLabel(next.start)}` : "No booking next"
  if (state === "booked") return booking.start > now ? `Due ${timeLabel(booking.start)}` : now - booking.start < 60_000 ? "Due now" : `Late ${minutes(now - booking.start)}`
  return booking.end > now ? `Until ${timeLabel(booking.end)}` : `Over by ${minutes(now - booking.end)}`
}

/** The floor right now, read again every few seconds so every phone and till shows the same. Tap a table to seat guests or free it. */
export function LiveTables({ initial }: { initial: LiveFloor }) {
  const router = useRouter()
  const [read, setRead] = useState(initial)
  const [stale, setStale] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<EditableBooking | null>(null)
  // The page may be drawn again (a booking saved) after the last read: the later one wins.
  const floor = initial.now > read.now ? initial : read

  const load = useCallback(async () => {
    const res = await fetchLiveFloor().catch(() => null)
    setStale(!res?.ok)
    if (res?.ok) setRead((old) => (res.floor.now > old.now ? res.floor : old))
  }, [])
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void load()
    }
    const t = setInterval(check, REFRESH_MS)
    document.addEventListener("visibilitychange", check)
    return () => {
      clearInterval(t)
      document.removeEventListener("visibilitychange", check)
    }
  }, [load])

  const tables = liveTables(floor)
  const free = tables.filter((t) => t.state === "free")
  const open = tables.find((t) => t.id === openId) ?? null
  const changed = async () => {
    await load()
    router.refresh()
  }
  return (
    <div className="grid gap-6">
      {stale ? (
        <Alert variant="destructive">
          <AlertTitle>Not updating</AlertTitle>
          <AlertDescription>The tables below are from {timeLabel(floor.now)}. Check your internet connection. We keep trying.</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="type-section">
          {free.length ? `${free.length} of ${tables.length} tables free now` : "No table is free now"}
          {free.length ? <span className="ml-2 text-sm font-normal text-muted-foreground">{seatsLabel(seatsIn(free))}</span> : null}
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {(["free", "booked", "seated"] as const).map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-4 rounded-sm border", BOX[s])} />
              {STATE_LABEL[s]} {tables.filter((t) => t.state === s).length}
            </li>
          ))}
        </ul>
      </div>
      {byArea(tables).map(({ area, tables: inArea }) => (
        <Card key={area} role="region" aria-label={area}>
          <CardContent className="grid gap-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-semibold">{area}</h2>
              <span className="text-sm text-muted-foreground">{inArea.filter((t) => t.state === "free").length} free</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
              {inArea.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOpenId(t.id)}
                  aria-label={`Table ${t.name}, ${seatsLabel(t.seats)}, ${STATE_LABEL[t.state]}, ${timing(t, floor.now)}${t.booking ? `, ${t.booking.name}` : ""}`}
                  className="grid min-w-0 gap-1 rounded-xl p-0.5 transition-transform focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:scale-95"
                >
                  <Chairs count={Math.min(5, Math.ceil(t.seats / 2))} className={CHAIR[t.state]} />
                  <span className={cn("flex min-h-24 min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors", BOX[t.state])}>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold">{t.name}</span>
                      <span className="shrink-0 text-xs">{t.booking ? guestsLabel(t.booking.guests) : seatsLabel(t.seats)}</span>
                    </span>
                    <span className="text-sm font-medium">{STATE_LABEL[t.state]}</span>
                    <span className="truncate text-xs">{timing(t, floor.now)}</span>
                    {t.booking ? <span className="truncate text-xs">{t.booking.tables.length > 1 ? `${tableNames(t.booking.tables)}, ` : ""}{t.booking.name}</span> : null}
                  </span>
                  <Chairs count={Math.min(5, Math.floor(t.seats / 2))} className={CHAIR[t.state]} />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
      <Sheet open={open !== null} onOpenChange={(on) => !on && setOpenId(null)}>
        <SheetContent className="overflow-y-auto">
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle>Table {open.name}</SheetTitle>
                <SheetDescription>{`${open.area}, ${seatsLabel(open.seats)}. ${STATE_LABEL[open.state]}. ${timing(open, floor.now)}.`}</SheetDescription>
              </SheetHeader>
              {open.booking ? (
                <InUse
                  key={open.booking.id}
                  booking={open.booking}
                  onDone={() => {
                    setOpenId(null)
                    void changed()
                  }}
                  onEdit={() => {
                    setOpenId(null)
                    setEditing(open.booking)
                  }}
                />
              ) : (
                <SeatForm
                  key={open.id}
                  table={open}
                  others={free.filter((t) => t.area === open.area && t.id !== open.id)}
                  floor={floor}
                  onDone={(ok) => {
                    if (ok) setOpenId(null)
                    void changed()
                  }}
                />
              )}
              {open.next ? (
                <p className="px-6 pb-6 text-sm text-muted-foreground">
                  Next booking: {timeLabel(open.next.start)}, {open.next.name}, {guestsLabel(open.next.guests)}.
                </p>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
      <BookingSheet
        booking={editing}
        onClose={() => {
          setEditing(null)
          void load()
        }}
      />
    </div>
  )
}

/** A table somebody has or is about to have. */
function InUse({ booking, onDone, onEdit }: { booking: LiveBooking; onDone: () => void; onEdit: () => void }) {
  const [pending, start] = useTransition()
  const names = tableNames(booking.tables)
  const set = (status: "seated" | "completed" | "no_show", said: string) =>
    start(async () => {
      const res = await setTableBookingStatus(booking.id, status)
      if (!res.ok) return void toast.error(res.error)
      const undo = async () => {
        // A request the restaurant had not answered yet comes back as confirmed.
        const back = await setTableBookingStatus(booking.id, booking.status === "new" ? "confirmed" : booking.status)
        if (back.ok) onDone()
        else toast.error(back.error)
      }
      toast.success(said, { action: { label: "Undo", onClick: () => void undo() } })
      onDone()
    })
  const seated = booking.status === "seated"
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-6 text-sm [&_dt]:text-muted-foreground">
        <dt>Name</dt>
        <dd className="font-medium break-words">{booking.name}</dd>
        {booking.phone ? (
          <>
            <dt>Mobile</dt>
            <dd><a href={`tel:${booking.phone}`} className="underline">{booking.phone}</a></dd>
          </>
        ) : null}
        <dt>Guests</dt>
        <dd>{booking.guests}</dd>
        <dt>Table</dt>
        <dd>{names}</dd>
        <dt>Time</dt>
        <dd>{timeLabel(booking.start)} to {timeLabel(booking.end)}</dd>
        {booking.code ? (
          <>
            <dt>Code</dt>
            <dd className="font-mono">{booking.code}</dd>
          </>
        ) : null}
        {booking.note ? (
          <>
            <dt>Note</dt>
            <dd className="break-words">{booking.note}</dd>
          </>
        ) : null}
      </dl>
      <SheetFooter>
        {seated ? (
          <Button disabled={pending} onClick={() => set("completed", `${names} is free.`)}><HugeiconsIcon icon={Logout03Icon} strokeWidth={2} data-icon="inline-start" />Guests left</Button>
        ) : (
          <>
            <Button disabled={pending} onClick={() => set("seated", `${booking.name} is seated at ${names}.`)}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Guests are here</Button>
            <Button variant="outline" disabled={pending} onClick={() => set("no_show", `${names} is free.`)}><HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} data-icon="inline-start" />Did not come</Button>
          </>
        )}
        <Button variant="outline" disabled={pending} onClick={onEdit}><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />{seated ? "Edit" : "Edit booking"}</Button>
      </SheetFooter>
    </>
  )
}

/** Seating guests who came without a booking. Only the number of guests is needed. */
function SeatForm({ table, others, floor, onDone }: { table: LiveTable; /** Free tables in the same area, to join for a larger group. */ others: LiveTable[]; floor: LiveFloor; onDone: (ok: boolean) => void }) {
  const [pending, start] = useTransition()
  const [v, setV] = useState({ guests: String(Math.min(2, table.seats)), name: "", phone: "" })
  const [joined, setJoined] = useState<string[]>([])
  const chosen = [table, ...others.filter((t) => joined.includes(t.id))]
  const guests = Number(v.guests)
  const short = guests - seatsIn(chosen)
  const until = walkInEnd(chosen, floor.now, floor.sittingMinutes)
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value })
  const save = () =>
    start(async () => {
      const res = await seatGuests({ guests, name: v.name, phone: v.phone, tableIds: chosen.map((t) => t.id) })
      if (res.ok) toast.success(`Guests seated at ${tableNames(chosen)}.`)
      else toast.error(res.error)
      onDone(res.ok)
    })
  return (
    <>
      <FieldGroup className="px-6">
        <Field>
          <FieldLabel htmlFor="lt-guests">Guests</FieldLabel>
          <Input id="lt-guests" type="number" inputMode="numeric" min={1} max={200} value={v.guests} onChange={set("guests")} />
          <FieldDescription>{short > 0 ? `${tableNames(chosen)} ${chosen.length > 1 ? "have" : "has"} ${seatsLabel(seatsIn(chosen))}. You need ${short} more.` : `Kept until ${timeLabel(until)}.`}</FieldDescription>
        </Field>
        {others.length && (guests > table.seats || joined.length) ? (
          <Field>
            <FieldLabel>Join another table</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {others.map((t) => {
                const on = joined.includes(t.id)
                return (
                  <ToggleChip key={t.id} on={on} onClick={() => setJoined(on ? joined.filter((id) => id !== t.id) : [...joined, t.id])}>
                    {t.name}, {seatsLabel(t.seats)}
                  </ToggleChip>
                )
              })}
            </div>
          </Field>
        ) : null}
        <Field>
          <FieldLabel htmlFor="lt-name">Guest&apos;s name (optional)</FieldLabel>
          <Input id="lt-name" maxLength={60} value={v.name} onChange={set("name")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="lt-phone">Mobile number (optional)</FieldLabel>
          <Input id="lt-phone" type="tel" inputMode="tel" maxLength={15} value={v.phone} onChange={set("phone")} />
        </Field>
      </FieldGroup>
      <SheetFooter>
        <Button disabled={pending || !(guests >= 1)} onClick={save}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving..." : "Seat guests"}</Button>
      </SheetFooter>
    </>
  )
}

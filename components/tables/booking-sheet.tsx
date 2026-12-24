"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"

import { SeatMap } from "@/components/tables/seat-map"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useNewParam } from "@/hooks/use-new-param"
import { durationLabel } from "@/lib/experts/settings"
import { istClock, istDate, istMoment } from "@/lib/experts/slots"
import { fetchBoard, saveTableBooking } from "@/lib/tables/actions"
import { type Board, type TableState, seatsIn, sittingEnd, tableNames, takenBetween, tapTable } from "@/lib/tables/plan"
import { toast } from "@/lib/toast"
import { Add01Icon, RefreshIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type EditableBooking = { id: string; name: string; phone: string; guests: number; note: string; date: string; time: string; /** Null for a request that has no table yet. */ start: number | null; tables: { id: string; name: string; area: string; seats: number }[] }

/** The next quarter of an hour, for a guest standing at the door. */
const nextQuarter = () => Math.ceil(Date.now() / 900_000) * 900_000

/** Adding a booking staff took, or changing one: who, when, and which tables on the plan. Staff can pick any time and any free tables. */
export function BookingSheet({ booking, onClose }: { booking: EditableBooking | "new" | null; onClose: () => void }) {
  return (
    <Sheet open={booking !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{booking === "new" ? "Add a booking" : "Edit booking"}</SheetTitle>
          <SheetDescription>{booking === "new" ? "For a phone call or a guest at the door. The table stops being offered online." : "Tell the guest about any change. Their ticket page shows it at once."}</SheetDescription>
        </SheetHeader>
        {booking ? <BookingForm key={booking === "new" ? "new" : booking.id} booking={booking === "new" ? null : booking} onClose={onClose} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function BookingForm({ booking, onClose }: { booking: EditableBooking | null; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [board, setBoard] = useState<Board | { error: string } | null>(null)
  const [v, setV] = useState(() => {
    const at = nextQuarter()
    return booking ? { name: booking.name, phone: booking.phone, guests: String(booking.guests), note: booking.note, date: booking.date, time: booking.time } : { name: "", phone: "", guests: "2", note: "", date: istDate(at), time: istClock(at) }
  })
  const [picked, setPicked] = useState(booking?.tables ?? [])
  const load = () =>
    fetchBoard()
      .then((r) => setBoard(r.ok ? r.board : { error: r.error }))
      .catch(() => setBoard({ error: "We could not load your tables." }))
  useEffect(() => void load(), [])

  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value })
  if (!board) return <div className="grid gap-4 px-6"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-48" /></div>
  if ("error" in board)
    return (
      <div className="grid justify-items-start gap-3 px-6">
        <p role="alert" className="text-sm text-destructive">{board.error}</p>
        <Button variant="outline" onClick={() => void load()}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />Try again</Button>
      </div>
    )
  if (board.tables.length === 0)
    return (
      <p className="px-6 text-sm text-muted-foreground">
        Add your tables first. <Link href="/table-bookings/tables" className="text-foreground underline">Open tables and rules</Link>
      </p>
    )

  const at = istMoment(v.date, v.time)
  // The booking being changed does not stand in its own way.
  const others = board.holds.filter(([id, from]) => !(booking?.start === from && booking.tables.some((t) => t.id === id)))
  const taken = at === null ? new Set<string>() : takenBetween(others, at, sittingEnd(board.rules, at))
  const states = new Map(board.tables.map((t): [string, TableState] => [t.id, at === null || taken.has(t.id) ? "taken" : "free"]))
  const clash = picked.filter((t) => taken.has(t.id))
  const seats = seatsIn(picked)
  const guests = Number(v.guests)
  const save = () =>
    start(async () => {
      const res = await saveTableBooking({ id: booking?.id ?? null, ...v, guests, tableIds: picked.map((t) => t.id) })
      if (!res.ok) {
        toast.error(res.error)
        return void load()
      }
      toast.success(booking ? "Booking saved." : "Booking added.")
      onClose()
      router.refresh()
    })
  return (
    <>
      <FieldGroup className="px-6">
        <div className="grid grid-cols-3 gap-3">
          <Field>
            <FieldLabel htmlFor="bs-date">Date</FieldLabel>
            <Input id="bs-date" type="date" value={v.date} min={istDate(board.now)} onChange={set("date")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="bs-time">Time</FieldLabel>
            <Input id="bs-time" type="time" value={v.time} onChange={set("time")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="bs-guests">Guests</FieldLabel>
            <Input id="bs-guests" type="number" inputMode="numeric" min={1} max={200} value={v.guests} onChange={set("guests")} />
          </Field>
        </div>
        <Field>
          <FieldLabel>Table</FieldLabel>
          <div className="max-h-96 overflow-y-auto rounded-xl border p-4 thin-scroll">
            <SeatMap tables={board.tables} states={states} chosen={picked.map((t) => t.id)} onTap={(t) => setPicked(tapTable(picked, t, guests || 1, 20))} />
          </div>
          <FieldDescription>
            {clash.length ? `${tableNames(clash)} has another booking at this time.` : picked.length === 0 ? `Pick one or more. Kept for ${durationLabel(board.rules.sittingMinutes)}.` : `${tableNames(picked)}, ${seats} ${seats === 1 ? "seat" : "seats"}${guests > seats ? `. You need ${guests - seats} more.` : "."}`}
          </FieldDescription>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="bs-name">Guest&apos;s name</FieldLabel>
            <Input id="bs-name" maxLength={60} value={v.name} onChange={set("name")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="bs-phone">Mobile number (optional)</FieldLabel>
            <Input id="bs-phone" type="tel" inputMode="tel" maxLength={15} value={v.phone} onChange={set("phone")} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="bs-note">Note (optional)</FieldLabel>
          <Textarea id="bs-note" rows={2} maxLength={300} value={v.note} onChange={set("note")} />
        </Field>
      </FieldGroup>
      <SheetFooter>
        <Button disabled={pending || at === null || picked.length === 0 || clash.length > 0} onClick={save}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving..." : booking ? "Save booking" : "Add booking"}</Button>
      </SheetFooter>
    </>
  )
}

export function AddBookingButton() {
  const [open, setOpen] = useState(false)
  useNewParam(() => setOpen(true))
  return (
    <>
      <Button onClick={() => setOpen(true)}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add booking</Button>
      <BookingSheet booking={open ? "new" : null} onClose={() => setOpen(false)} />
    </>
  )
}

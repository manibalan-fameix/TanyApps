"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react"
import { ArrowLeft02Icon, Calendar03Icon, RestaurantTableIcon, Ticket01Icon, UserMultiple02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { bookTables, getTableBoard } from "@/app/(tenant)/sites/[dealer]/book-table/actions"
import { SeatLegend, SeatMap } from "@/components/tables/seat-map"
import { TablesFree } from "@/components/tables/tables-free"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { durationLabel } from "@/lib/experts/settings"
import { dateLabel, istDate, istMidnight, timeLabel } from "@/lib/experts/slots"
import { type Board, type PlanTable, type SlotState, bestTables, bookingDays, choiceError, guestsLabel, seatsIn, slotState, tableNames, tableStates, tapTable } from "@/lib/tables/plan"
import { type RecentTable, readRecentTables, rememberTable } from "@/lib/tables/recent"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const IST = "Asia/Kolkata"
const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: IST })
const dayOf = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: IST })
const monthOf = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: IST })
const hourOf = (at: number) => new Date(at + 330 * 60_000).getUTCHours()
const PARTS = [
  { label: "Morning", has: (h: number) => h >= 5 && h < 12 },
  { label: "Afternoon", has: (h: number) => h >= 12 && h < 17 },
  { label: "Evening", has: (h: number) => h >= 17 || h < 5 },
]
const SLOT_NOTE: Record<SlotState, string> = { open: "Available", filling: "Filling fast", full: "Full" }

/** How often the plan is read again while a guest looks at it. */
const REFRESH_MS = 20_000
const ROW = "-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
const CHIP = "shrink-0 snap-start rounded-xl border transition-colors enabled:hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"

type Upcoming = { code: string; start: number }

/**
 * Booking a table the way people book a cinema seat: how many, which day and time, pick the table on the plan, then confirm. The step is
 * in the address, so the phone's back button goes one step back.
 */
export function TableBooking({ restaurant, initial, me, mine }: { restaurant: string; initial: Board; /** The signed-in guest's own details. */ me: { name: string; phone: string } | null; /** Their bookings still to come. */ mine: Upcoming[] }) {
  const router = useRouter()
  const params = useSearchParams()
  const [board, setBoard] = useState(initial)
  const { rules, tables } = board
  const [picked, setPicked] = useState<string[]>([])
  const [day, setDay] = useState<string | null>(null)
  const [details, setDetails] = useState({ name: me?.name ?? "", phone: me?.phone ?? "", note: "" })
  const [error, setError] = useState<{ field?: string; message: string } | null>(null)
  const [pending, start] = useTransition()

  const days = useMemo(() => bookingDays(board), [board])
  const asked = Number(params.get("guests"))
  const guests = Number.isInteger(asked) && asked >= 1 && asked <= rules.maxGuests ? asked : Math.min(2, rules.maxGuests)
  const askedAt = Number(params.get("at"))
  const at = days.some((d) => d.starts.includes(askedAt)) ? askedAt : null
  const chosen = picked.flatMap((id) => tables.filter((t) => t.id === id))
  const wrong = choiceError(chosen, tables, guests, rules)
  const step = at === null ? "time" : params.get("step") === "details" && !wrong ? "details" : "table"

  const go = (next: { guests?: number; at?: number | null; step?: "details" }, replace = false) => {
    const q = new URLSearchParams({ guests: String(next.guests ?? guests) })
    const time = next.at === undefined ? at : next.at
    if (time !== null) q.set("at", String(time))
    if (next.step) q.set("step", next.step)
    window.history[replace ? "replaceState" : "pushState"](null, "", `?${q}`)
  }

  /** Reads the plan again. A picked table someone else just took is dropped, and the guest is told. */
  const refresh = useCallback(async () => {
    const res = await getTableBoard().catch(() => null)
    if (res?.ok) setBoard(res.board)
    return res?.ok ? res.board : null
  }, [])
  const check = useEffectEvent(async () => {
    if (document.visibilityState !== "visible" || pending) return
    const now = await refresh()
    if (!now || at === null || picked.length === 0) return
    const states = tableStates(now, at, guests)
    const lost = chosen.filter((t) => states.get(t.id) !== "free")
    if (!lost.length) return
    setPicked(picked.filter((id) => !lost.some((t) => t.id === id)))
    toast.warning(`${tableNames(lost)} was just taken. Please pick another table.`)
  })
  useEffect(() => {
    const t = setInterval(() => void check(), REFRESH_MS)
    const seen = () => void check()
    document.addEventListener("visibilitychange", seen)
    return () => {
      clearInterval(t)
      document.removeEventListener("visibilitychange", seen)
    }
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step])
  /** The picked time is brought into view in its own row; the page itself stays where it is. */
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const row = current.current?.parentElement
    if (row && current.current) row.scrollLeft = current.current.offsetLeft - row.offsetLeft - (row.clientWidth - current.current.clientWidth) / 2
  }, [at, step])

  const pickTime = (time: number) => {
    setPicked([])
    go({ at: time }, at !== null)
  }
  const tap = (table: PlanTable) => {
    setPicked(tapTable(chosen, table, guests).map((t) => t.id))
    // Back here because a table was lost: the next pick must not jump ahead to the details.
    if (params.has("step")) go({}, true)
  }
  const confirm = () =>
    start(async () => {
      if (at === null) return
      setError(null)
      const res = await bookTables({ start: at, guests, tableIds: chosen.map((t) => t.id), ...details }).catch(() => ({ ok: false as const, error: "We could not reach the restaurant. Check your connection and try again.", field: undefined, retry: undefined }))
      if (res.ok) {
        rememberTable({ code: res.code, start: at })
        router.replace(`/book-table/${res.code}`)
        return
      }
      if (res.retry) {
        toast.error(res.error)
        setPicked([])
        await refresh()
        go({}, true)
        return
      }
      const field = res.field && ["name", "phone", "note"].includes(res.field) ? res.field : undefined
      setError({ field, message: res.error })
      if (!field) toast.error(res.error)
    })

  if (days.length === 0) return <p className="rounded-2xl border p-6 text-center text-sm text-muted-foreground">No times are open in the coming days. Please call us and we will find a table for you.</p>

  if (step === "time" || at === null) {
    const shown = days.find((d) => d.date === day) ?? days[0]
    return (
      <div className="grid gap-8">
        <UpcomingTables mine={mine} />
        <TablesFree />
        <section aria-labelledby="tb-guests" className="grid gap-3">
          <h2 id="tb-guests" className="font-semibold">How many guests?</h2>
          <div role="radiogroup" aria-labelledby="tb-guests" className={ROW}>
            {Array.from({ length: rules.maxGuests }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={n === guests} aria-label={guestsLabel(n)} onClick={() => go({ guests: n }, true)} className={cn(CHIP, "size-11 text-sm font-semibold")}>
                {n}
              </button>
            ))}
          </div>
        </section>
        <section aria-labelledby="tb-date" className="grid gap-3">
          <h2 id="tb-date" className="font-semibold">Which day?</h2>
          <div role="radiogroup" aria-labelledby="tb-date" className={ROW}>
            {days.map((d) => {
              const midnight = istMidnight(d.date)
              return (
                <button key={d.date} type="button" role="radio" aria-checked={d.date === shown.date} onClick={() => setDay(d.date)} className={cn(CHIP, "flex w-16 flex-col items-center py-2 text-xs")}>
                  <span>{d.date === istDate(board.now) ? "Today" : weekday.format(midnight)}</span>
                  <span className="text-lg leading-tight font-bold">{dayOf.format(midnight)}</span>
                  <span>{monthOf.format(midnight)}</span>
                </button>
              )
            })}
          </div>
        </section>
        <section aria-labelledby="tb-time" className="grid gap-4">
          <div>
            <h2 id="tb-time" className="font-semibold">Pick a time</h2>
            <p className="text-sm text-muted-foreground">Your table is kept for {durationLabel(rules.sittingMinutes)}.</p>
          </div>
          {PARTS.map((part) => {
            const starts = shown.starts.filter((s) => part.has(hourOf(s)))
            if (!starts.length) return null
            return (
              <div key={part.label} className="grid gap-2">
                <p className="text-sm text-muted-foreground">{part.label}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                  {starts.map((s) => {
                    const state = slotState(board, s, guests)
                    return (
                      <button key={s} type="button" disabled={state === "full"} onClick={() => pickTime(s)} className={cn(CHIP, "flex h-14 flex-col items-center justify-center border-foreground/25 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted/40 disabled:text-muted-foreground/70", state === "filling" && "border-primary")}>
                        <span className="text-sm font-semibold">{timeLabel(s)}</span>
                        <span className={cn("text-[11px]", state === "filling" ? "font-medium text-primary" : "text-muted-foreground")}>{SLOT_NOTE[state]}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </section>
      </div>
    )
  }

  const states = tableStates(board, at, guests)
  const sameDay = days.find((d) => d.starts.includes(at))!.starts
  const missing = guests - seatsIn(chosen)

  return (
    <div className="grid gap-5 pb-28">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="icon-lg" className="-ml-2 shrink-0 max-md:hidden" aria-label={step === "details" ? "Back to the tables" : "Back to the times"} onClick={() => (step === "details" ? go({}) : go({ at: null }))}>
          <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} className="size-5" />
        </Button>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{step === "details" ? "Your details" : "Pick your table"}</h2>
          <p className="truncate text-sm text-muted-foreground">{dateLabel(at)}, {timeLabel(at)} · {guestsLabel(guests)}</p>
        </div>
      </div>

      {step === "table" ? (
        <>
          <div role="radiogroup" aria-label="Time" className={ROW}>
            {sameDay.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={s === at} disabled={slotState(board, s, guests) === "full"} ref={s === at ? current : undefined} onClick={() => s !== at && pickTime(s)} className={cn(CHIP, "h-10 px-4 text-sm font-medium disabled:bg-muted/40 disabled:text-muted-foreground/60 disabled:line-through")}>
                {timeLabel(s)}
              </button>
            ))}
          </div>
          <div className="grid gap-8 rounded-2xl border bg-card p-4 sm:p-8">
            <SeatMap tables={tables} states={states} chosen={picked} best={bestTables(board, states, guests)} onTap={tap} />
            <SeatLegend large={[...states.values()].includes("large")} />
          </div>
        </>
      ) : (
        <div className="grid gap-5 md:grid-cols-[1fr_20rem] md:items-start">
          <FieldGroup>
            <Field data-invalid={error?.field === "name"}>
              <FieldLabel htmlFor="tb-name">Your name</FieldLabel>
              <Input id="tb-name" autoComplete="name" maxLength={60} value={details.name} aria-invalid={error?.field === "name"} onChange={(e) => setDetails({ ...details, name: e.target.value })} />
              {error?.field === "name" ? <FieldError>{error.message}</FieldError> : null}
            </Field>
            <Field data-invalid={error?.field === "phone"}>
              <FieldLabel htmlFor="tb-phone">Mobile number</FieldLabel>
              <Input id="tb-phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} value={details.phone} aria-invalid={error?.field === "phone"} onChange={(e) => setDetails({ ...details, phone: e.target.value })} />
              {error?.field === "phone" ? <FieldError>{error.message}</FieldError> : null}
            </Field>
            <Field data-invalid={error?.field === "note"}>
              <FieldLabel htmlFor="tb-note">Anything we should know? (optional)</FieldLabel>
              <Textarea id="tb-note" rows={3} maxLength={300} placeholder="Birthday, high chair, wheelchair" value={details.note} onChange={(e) => setDetails({ ...details, note: e.target.value })} />
              {error?.field === "note" ? <FieldError>{error.message}</FieldError> : null}
            </Field>
          </FieldGroup>
          <dl className="grid gap-3 rounded-2xl border bg-card p-4 text-sm">
            <p className="font-semibold">{restaurant}</p>
            <SummaryRow icon={Calendar03Icon} label="When" value={`${dateLabel(at)}, ${timeLabel(at)}`} />
            <SummaryRow icon={RestaurantTableIcon} label={chosen.length > 1 ? "Tables" : "Table"} value={`${tableNames(chosen)}, ${chosen[0].area}`} />
            <SummaryRow icon={UserMultiple02Icon} label="Guests" value={guestsLabel(guests)} />
            <p className="border-t pt-3 text-muted-foreground">Nothing to pay now. {rules.autoConfirm ? "Your table is confirmed at once." : "We hold your table and confirm it soon."}</p>
          </dl>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[var(--safe-area-inset-bottom,0px)]">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-4 py-3">
          <div className="min-w-0" aria-live="polite">
            <p className="text-xs text-muted-foreground">{chosen.length ? "Selected" : guestsLabel(guests)}</p>
            <p className="truncate font-semibold">
              {chosen.length === 0 ? "Pick a table" : missing > 0 ? `${tableNames(chosen)} · add ${missing} more ${missing === 1 ? "seat" : "seats"}` : `${tableNames(chosen)} · ${seatsIn(chosen)} seats`}
            </p>
          </div>
          <Button type="button" size="lg" className="h-12 min-w-36 px-8 text-base" disabled={Boolean(wrong) || pending} onClick={() => (step === "details" ? confirm() : go({ step: "details" }))}>
            {step === "details" ? (pending ? "Booking..." : "Confirm booking") : "Proceed"}
          </Button>
        </div>
      </div>
    </div>
  )
}

function SummaryRow({ icon, label, value }: { icon: typeof Calendar03Icon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <HugeiconsIcon icon={icon} strokeWidth={2} className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium">{value}</dd>
      </div>
    </div>
  )
}

/** Tickets still to come: the signed-in guest's, and those booked in this browser. */
function UpcomingTables({ mine }: { mine: Upcoming[] }) {
  const [recent, setRecent] = useState<RecentTable[]>([])
  // Read after the page loads: the server cannot see this browser's storage.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setRecent(readRecentTables()), [])
  const all = [...mine, ...recent.filter((r) => !mine.some((m) => m.code === r.code))]
  if (!all.length) return null
  return (
    <ul className="grid gap-2">
      {all.map((b) => (
        <li key={b.code}>
          <Link href={`/book-table/${b.code}`} className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-3 text-sm transition-colors hover:bg-primary/10">
            <HugeiconsIcon icon={Ticket01Icon} strokeWidth={2} className="size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate"><span className="font-semibold">Your booking</span> · {dateLabel(b.start)}, {timeLabel(b.start)}</span>
            <span className="font-medium text-primary">View</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

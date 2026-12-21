"use client"

import { useEffect, useState } from "react"
import { Calendar03Icon, Clock01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { getFreeTimes } from "@/app/(tenant)/sites/[dealer]/actions"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { durationLabel } from "@/lib/experts/settings"
import { type DaySlots, istMidnight, timeLabel, visitLabel } from "@/lib/experts/slots"
import { cn } from "@/lib/utils"

const IST = "Asia/Kolkata"
const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: IST })
const dayOf = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: IST })
const monthOf = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: IST })

const hourOf = (at: number) => new Date(at + 330 * 60_000).getUTCHours()
const PARTS = [
  { label: "Morning", has: (h: number) => h < 12 },
  { label: "Afternoon", has: (h: number) => h >= 12 && h < 17 },
  { label: "Evening", has: (h: number) => h >= 17 },
]

type Loaded = { key: string } & ({ ok: true; minutes: number; days: DaySlots[] } | { ok: false; error: string })

/** Pick a free day, then a free time. The times come from the professional's working hours, bookings and calendar. */
export function VisitTimePicker({ lines, value, onChange, error, refresh = 0 }: { lines: { itemId: string; qty: number }[]; value: number | null; onChange: (start: number | null) => void; error?: string; /** Raise it to read the free times again, after a time was taken by someone else. */ refresh?: number }) {
  const wanted = JSON.stringify(lines.map((l) => ({ itemId: l.itemId, qty: l.qty })))
  const [again, setAgain] = useState(0)
  const key = `${wanted}:${refresh}:${again}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [pickedDay, setPickedDay] = useState<string | null>(null)

  useEffect(() => {
    let stale = false
    getFreeTimes(JSON.parse(wanted))
      .then((r) => {
        if (stale) return
        setLoaded({ key, ...r })
        // A longer visit, or someone else's booking, can take away the time that was chosen.
        if (value !== null && (!r.ok || !r.days.some((d) => d.starts.includes(value)))) onChange(null)
      })
      .catch(() => !stale && setLoaded({ key, ok: false, error: "We could not load the free times." }))
    return () => {
      stale = true
    }
    // Read again only when the services change or a refresh is asked for, not when a time is picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const now = loaded?.key === key ? loaded : null
  if (!now)
    return (
      <div className="grid gap-3" role="status" aria-label="Loading free times">
        <div className="flex gap-2 overflow-hidden">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-18 w-16 shrink-0 rounded-xl" />)}</div>
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    )
  if (!now.ok)
    return (
      <div className="grid justify-items-start gap-2">
        <p role="alert" className="text-sm text-destructive md:text-base">{now.error}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setAgain((n) => n + 1)}>Try again</Button>
      </div>
    )
  if (now.days.length === 0) return <p className="text-sm text-muted-foreground md:text-base">No free times in the coming days. Please call us and we will find a time for you.</p>

  const day = now.days.find((d) => d.date === pickedDay) ?? now.days.find((d) => value !== null && d.starts.includes(value)) ?? now.days[0]
  return (
    <div className="grid gap-4">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground md:text-base">
        <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} className="size-4 shrink-0" />
        Takes about {durationLabel(now.minutes)}
      </p>
      <div role="radiogroup" aria-label="Date" className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {now.days.map((d) => {
          const at = istMidnight(d.date)
          return (
            <button
              key={d.date}
              type="button"
              role="radio"
              aria-checked={d.date === day.date}
              onClick={() => {
                setPickedDay(d.date)
                if (value !== null && !d.starts.includes(value)) onChange(null)
              }}
              className="flex w-16 shrink-0 snap-start flex-col items-center rounded-xl border py-2 text-xs transition-colors hover:bg-muted/50 aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
            >
              <span>{weekday.format(at)}</span>
              <span className="text-lg leading-tight font-bold">{dayOf.format(at)}</span>
              <span>{monthOf.format(at)}</span>
            </button>
          )
        })}
      </div>
      <div role="radiogroup" aria-label="Time" className="grid gap-3">
        {PARTS.map((part) => {
          const starts = day.starts.filter((s) => part.has(hourOf(s)))
          if (!starts.length) return null
          return (
            <div key={part.label} className="grid gap-2">
              <p className="text-sm font-medium">{part.label}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {starts.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={s === value}
                    onClick={() => onChange(s)}
                    className="h-11 rounded-xl border text-sm font-medium transition-colors hover:bg-muted/50 aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
                  >
                    {timeLabel(s)}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      {value !== null ? (
        <p role="status" className={cn("flex items-center gap-2 rounded-xl bg-primary/5 p-3 text-sm font-semibold md:text-base")}>
          <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} className="size-5 shrink-0 text-primary" />
          {visitLabel(new Date(value), new Date(value + now.minutes * 60_000))}
        </p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive md:text-base">{error}</p> : null}
    </div>
  )
}

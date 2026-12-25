"use client"

import { useEffect, useMemo, useState } from "react"

import { getRentalDays } from "@/app/(tenant)/sites/[dealer]/actions"
import { useT } from "@/components/i18n/i18n-provider"
import { Calendar } from "@/components/ui/calendar"
import { RENT_AHEAD_DAYS, type RentalTerms, addDays, dayLabel } from "@/lib/restaurant/rental"
import { cn } from "@/lib/utils"

/** A YYYY-MM-DD day as a local midnight, which is what the calendar draws, and back. */
const toDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d)
}
const toDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/**
 * The pickup date of a rented piece. Days when every piece is out (or resting after a return) cannot be picked; the stretch the
 * customer would have it is shaded once a day is chosen. The server checks the days again when the order is placed.
 */
export function RentDatePicker({ itemId, terms, value, onChange, error, refresh = 0 }: { itemId: string; terms: RentalTerms; value: string | null; onChange: (day: string) => void; error?: boolean; /** Raised to ask for the booked days again. */ refresh?: number }) {
  const t = useT()
  const [state, setState] = useState<{ today: string; taken: Set<string> } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void getRentalDays(itemId).then((res) => {
      if (!live) return
      if (res.ok) setState({ today: res.today, taken: new Set(res.taken) })
      else setFailed(res.error)
    })
    return () => {
      live = false
    }
  }, [itemId, refresh])

  const range = useMemo(() => (value ? { from: toDate(value), to: toDate(addDays(value, terms.days - 1)) } : undefined), [value, terms.days])
  if (failed) return <p className="text-sm text-destructive">{failed}</p>
  if (!state) return <div aria-busy className="h-80 animate-pulse rounded-2xl bg-muted" />
  const first = toDate(state.today)
  const last = toDate(addDays(state.today, RENT_AHEAD_DAYS))
  return (
    <div className={cn("grid gap-2 rounded-2xl border p-2", error && "border-destructive")}>
      <Calendar
        mode="single"
        selected={value ? toDate(value) : undefined}
        onSelect={(d) => d && onChange(toDay(d))}
        defaultMonth={value ? toDate(value) : first}
        startMonth={first}
        endMonth={last}
        disabled={[{ before: first }, { after: last }, (d: Date) => state.taken.has(toDay(d))]}
        modifiers={{ booked: (d: Date) => state.taken.has(toDay(d)), ...(range ? { renting: range } : {}) }}
        modifiersClassNames={{ booked: "line-through opacity-50", renting: "bg-primary/10 rounded-md" }}
        className="mx-auto"
      />
      <p className="px-2 pb-1 text-sm" aria-live="polite">
        {value ? t("Pickup {from} · return {to}", { from: dayLabel(value), to: dayLabel(addDays(value, terms.days - 1)) }) : <span className="text-muted-foreground">{t("Pick the day you collect it. Crossed-out days are booked.")}</span>}
      </p>
    </div>
  )
}

"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { unblockCalendarTime } from "@/lib/experts/actions"
import { dateLabel, istDate, timeLabel } from "@/lib/experts/slots"
import type { BusinessHours } from "@/lib/hours"
import { type OrderStatus, statusLabel } from "@/lib/restaurant/orders"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const HOUR = 3_600_000
const DAY = 24 * HOUR
const ROW = 3.5 // rem per hour

export type CalendarBlock = { id: string; start: number; end: number; title: string } & ({ kind: "booking"; detail: string; place: string; status: string } | { kind: "blocked" } | { kind: "busy" })

const LOOK: Record<CalendarBlock["kind"], string> = {
  booking: "border-primary/40 bg-primary/10 text-foreground hover:bg-primary/15",
  blocked: "border-border bg-muted text-muted-foreground hover:bg-muted/70",
  busy: "border-dashed border-border bg-background text-muted-foreground",
}

const span = (b: CalendarBlock) => (b.end - b.start >= DAY ? `${dateLabel(b.start)} to ${dateLabel(b.end - 1)}` : `${timeLabel(b.start)} to ${timeLabel(b.end)}`)
const statusOf = (b: CalendarBlock) => (b.kind === "booking" ? statusLabel(b.status as OrderStatus, "visit") : b.kind === "blocked" ? "Blocked" : "Busy")

/** The hours worth showing: the working day, stretched to fit anything outside it. */
function shownHours(hours: BusinessHours | null | undefined, monday: number, blocks: CalendarBlock[]): [number, number] {
  let from = 9
  let to = 19
  for (const d of Object.values(hours ?? {})) {
    if (!d) continue
    const open = Number(d.open.slice(0, 2))
    const close = Math.ceil(Number(d.close.slice(0, 2)) + Number(d.close.slice(3)) / 60)
    from = Math.min(from, open)
    to = Math.max(to, close <= open ? 24 : close)
  }
  for (const b of blocks) {
    if (b.end - b.start >= DAY / 2) continue // a day off should not open up the night
    from = Math.min(from, Math.floor(((b.start - monday) % DAY + DAY) % DAY / HOUR))
    to = Math.max(to, Math.ceil(((b.end - 1 - monday) % DAY + DAY) % DAY / HOUR))
  }
  return [from, Math.min(24, to)]
}

/** A week: seven columns on a wide screen, a list by day on a phone. */
export function WeekCalendar({ monday, now, blocks, hours }: { monday: number; now: number; blocks: CalendarBlock[]; hours: BusinessHours | null | undefined }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [removing, setRemoving] = useState<CalendarBlock | null>(null)
  const [from, to] = shownHours(hours, monday, blocks)
  const days = Array.from({ length: 7 }, (_, i) => monday + i * DAY)
  const on = (day: number) => blocks.filter((b) => b.start < day + DAY && b.end > day).sort((a, b) => a.start - b.start)

  const open = (b: CalendarBlock, className: string, style: React.CSSProperties | undefined, children: React.ReactNode) => {
    const look = cn("overflow-hidden border text-left transition-colors", LOOK[b.kind], className)
    if (b.kind === "booking") return <Link key={b.id} href={`/orders/${b.id}`} className={look} style={style} title={`${b.title}, ${span(b)}`}>{children}</Link>
    if (b.kind === "blocked") return <button key={b.id} type="button" onClick={() => setRemoving(b)} className={look} style={style} title={`${b.title}, ${span(b)}`}>{children}</button>
    return <div key={b.id} className={look} style={style} title={`${b.title}, ${span(b)}`}>{children}</div>
  }

  return (
    <>
      <Card className="hidden overflow-hidden py-0 lg:block">
        <CardContent className="px-0">
          <div className="grid grid-cols-[4rem_repeat(7,minmax(0,1fr))] border-b">
            <span />
            {days.map((d) => (
              <p key={d} className={cn("border-l px-2 py-3 text-center text-sm font-medium", istDate(d) === istDate(now) && "text-primary")}>{dateLabel(d)}</p>
            ))}
          </div>
          <div className="grid max-h-[70vh] grid-cols-[4rem_repeat(7,minmax(0,1fr))] overflow-y-auto">
            <div style={{ height: `${(to - from) * ROW}rem` }} className="relative">
              {Array.from({ length: to - from }, (_, i) => (
                <span key={i} className="absolute right-2 text-xs text-muted-foreground" style={{ top: `${i * ROW + 0.25}rem` }}>{timeLabel(monday + (from + i) * HOUR)}</span>
              ))}
            </div>
            {days.map((d) => {
              const top = d + from * HOUR
              const bottom = d + to * HOUR
              return (
                <div key={d} className="relative border-l" style={{ height: `${(to - from) * ROW}rem` }}>
                  {Array.from({ length: to - from }, (_, i) => <span key={i} aria-hidden className="absolute inset-x-0 border-t border-border/60" style={{ top: `${i * ROW}rem` }} />)}
                  {on(d)
                    .filter((b) => b.start < bottom && b.end > top)
                    .map((b) => {
                      const y = ((Math.max(b.start, top) - top) / HOUR) * ROW
                      const h = ((Math.min(b.end, bottom) - Math.max(b.start, top)) / HOUR) * ROW
                      return open(
                        b,
                        cn("absolute rounded-lg px-2 py-1 text-xs", b.kind === "booking" ? "inset-x-1 z-10" : "inset-x-0.5"),
                        { top: `${y}rem`, height: `${Math.max(1.5, h - 0.125)}rem` },
                        <>
                          <span className="block truncate font-semibold">{b.title}</span>
                          <span className="block truncate">{span(b)}</span>
                          {b.kind === "booking" ? <span className="block truncate text-muted-foreground">{b.detail}</span> : null}
                        </>,
                      )
                    })}
                  {now >= top && now < bottom ? <span aria-hidden className="absolute inset-x-0 z-20 border-t-2 border-primary" style={{ top: `${((now - top) / HOUR) * ROW}rem` }} /> : null}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:hidden">
        {days.map((d) => {
          const list = on(d)
          return (
            <section key={d} className="grid gap-2" aria-label={dateLabel(d)}>
              <h2 className={cn("text-sm font-semibold", istDate(d) === istDate(now) && "text-primary")}>{dateLabel(d)}{istDate(d) === istDate(now) ? " · Today" : ""}</h2>
              {list.length === 0 ? <p className="text-sm text-muted-foreground">Nothing booked</p> : null}
              {list.map((b) =>
                open(
                  b,
                  "grid gap-1 rounded-xl p-3 text-sm",
                  undefined,
                  <>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{span(b)}</span>
                      <Badge variant={b.kind === "booking" && b.status === "new" ? "default" : "secondary"}>{statusOf(b)}</Badge>
                    </span>
                    <span>{b.title}</span>
                    {b.kind === "booking" ? <span className="text-muted-foreground">{b.detail}{b.place ? ` · ${b.place}` : ""}</span> : null}
                  </>,
                ),
              )}
            </section>
          )
        })}
      </div>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Open this time for bookings?</AlertDialogTitle>
            <AlertDialogDescription>{removing ? `${removing.title}, ${span(removing)}. Customers can book it again.` : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep blocked</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={() =>
                removing &&
                start(async () => {
                  const res = await unblockCalendarTime(removing.id)
                  if (res.ok) toast.success("That time is open again.")
                  else toast.error(res.error)
                  setRemoving(null)
                  router.refresh()
                })
              }
            >
              Remove block
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

import Link from "next/link"
import { inArray } from "drizzle-orm"
import { ArrowLeft01Icon, ArrowRight01Icon, Calendar03Icon, Settings02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { BlockTimeButton } from "@/components/experts/block-time"
import { type CalendarBlock, WeekCalendar } from "@/components/experts/week-calendar"
import { PageHeader } from "@/components/restaurant/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { requireIndustry } from "@/lib/core/guards"
import { orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { place } from "@/lib/experts/events"
import { istDate, istMidnight } from "@/lib/experts/slots"
import { activeAppointments, knownBusy, linkedCalendar } from "@/lib/experts/store"
import { summariseHours } from "@/lib/hours"
import { expireUnpaidOrders } from "@/lib/restaurant/payments"
import { cn } from "@/lib/utils"

export const metadata = { title: "Calendar" }
export const dynamic = "force-dynamic"

const DAY = 86_400_000
const range = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })

/** One week of a professional's time: bookings, time they blocked, and what their own calendar already holds. */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const { dealer } = await requireIndustry("experts")
  const { week } = await searchParams
  const asked = typeof week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(week) ? istMidnight(week) : Number.NaN
  const day = istMidnight(istDate(Number.isNaN(asked) ? new Date().getTime() : asked))
  const monday = day - ((new Date(day + 330 * 60_000).getUTCDay() + 6) % 7) * DAY
  const end = monday + 7 * DAY

  await expireUnpaidOrders(dealer.id)
  const db = scopedDb(dealer.id)
  const [held, busy, linked] = await Promise.all([activeAppointments(db, new Date(monday), new Date(end)), knownBusy(dealer.id), linkedCalendar(dealer.id)])
  const ids = held.flatMap((a) => (a.orderId ? [a.orderId] : []))
  const booked = new Map((ids.length ? await db.orders.select(inArray(orders.id, ids)) : []).map((o) => [o.id, o]))

  const blocks: CalendarBlock[] = [
    ...held
      .filter((a) => a.endsAt.getTime() > monday)
      .map((a): CalendarBlock => {
        const o = a.orderId ? booked.get(a.orderId) : undefined
        const at = { start: a.startsAt.getTime(), end: a.endsAt.getTime() }
        return o
          ? { kind: "booking", id: o.id, ...at, title: o.customerName, detail: o.lines.map((l) => `${l.qty > 1 ? `${l.qty}× ` : ""}${l.name}`).join(", "), place: place(o), status: o.status }
          : { kind: "blocked", id: a.id, ...at, title: a.note || "Blocked" }
      }),
    ...busy.filter(([from, to]) => from < end && to > monday).map(([from, to]): CalendarBlock => ({ kind: "busy", id: `busy-${from}`, start: from, end: to, title: "Busy in your calendar" })),
  ]
  const link = (at: number) => `/calendar?week=${istDate(at)}`
  const hours = summariseHours(dealer.businessHours)
  return (
    <div data-wide className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="Calendar" description={hours ? `Working hours: ${hours}` : "Your bookings and blocked time."}>
        <Link href="/settings/calendar" className={cn(buttonVariants({ variant: "outline" }))}><HugeiconsIcon icon={Settings02Icon} strokeWidth={2} data-icon="inline-start" />
          {linked.connected ? "Calendar settings" : "Connect my calendar"}
        </Link>
        <BlockTimeButton today={istDate(new Date().getTime())} />
      </PageHeader>
      {!hours ? (
        <Alert variant="destructive">
          <AlertTitle>Customers cannot book yet</AlertTitle>
          <AlertDescription>
            <Link href="/settings/hours" className="underline">Set your working hours</Link> so your free times show on your booking page.
          </AlertDescription>
        </Alert>
      ) : null}
      {linked.error ? (
        <Alert variant="destructive">
          <AlertTitle>Your own calendar could not be read</AlertTitle>
          <AlertDescription>
            {linked.error} Until then the last times we read are used. <Link href="/settings/calendar" className="underline">Open calendar settings</Link>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">{range.format(monday)} to {range.format(end - DAY)}</p>
        <div className="flex gap-2">
          <Link href={link(monday - 7 * DAY)} aria-label="Previous week" className={cn(buttonVariants({ variant: "outline", size: "icon" }))}>
            <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
          </Link>
          <Link href="/calendar" className={cn(buttonVariants({ variant: "outline" }))}><HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" />Today</Link>
          <Link href={link(end)} aria-label="Next week" className={cn(buttonVariants({ variant: "outline", size: "icon" }))}>
            <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} />
          </Link>
        </div>
      </div>
      <WeekCalendar monday={monday} now={new Date().getTime()} blocks={blocks} hours={dealer.businessHours} />
    </div>
  )
}

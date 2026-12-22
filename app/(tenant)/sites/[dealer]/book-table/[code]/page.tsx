import Link from "next/link"
import { notFound } from "next/navigation"
import type { CSSProperties } from "react"
import { Calendar03Icon, Call02Icon, Location01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { StorePage } from "@/components/restaurant/store/ui"
import { CancelTable } from "@/components/tables/cancel-table"
import { buttonVariants } from "@/components/ui/button"
import { tenantUrl } from "@/lib/env"
import { googleCalendarLink } from "@/lib/experts/calendar"
import { dateLabel, timeLabel } from "@/lib/experts/slots"
import { mapsUrl } from "@/lib/restaurant/location"
import { readServiceArea } from "@/lib/restaurant/service-area"
import { guestsLabel, tableNames } from "@/lib/tables/plan"
import type { TableStatus } from "@/lib/tables/status"
import { bookingByCode } from "@/lib/tables/store"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { themeToCssVars } from "@/lib/theme/tokens"
import { cn } from "@/lib/utils"

export const metadata = { title: "Your table", robots: { index: false } }
export const dynamic = "force-dynamic"

const HEADLINE: Record<TableStatus, { title: string; body: string }> = {
  new: { title: "We have your booking", body: "Your table is held. The restaurant will confirm it soon." },
  confirmed: { title: "Your table is booked", body: "Show this page when you arrive." },
  seated: { title: "Enjoy your meal", body: "You are at your table." },
  completed: { title: "Thank you for coming", body: "We hope to see you again." },
  no_show: { title: "This booking has ended", body: "We missed you. You can book another table any time." },
  declined: { title: "The restaurant could not take this booking", body: "Please pick another time, or call us." },
  cancelled: { title: "Booking cancelled", body: "Your table was given back." },
}

/** The guest's ticket. The code in the address is the key, as it is for an order. */
export default async function TableTicketPage({ params }: { params: Promise<{ dealer: string; code: string }> }) {
  const { dealer: slug, code } = await params
  const dealer = await getPublicDealer(slug)
  if (!dealer || dealer.suspended || dealer.industry !== "restaurants" || !/^[A-Za-z0-9]{6}$/.test(code)) notFound()
  const booking = await bookingByCode(dealer.id, code.toUpperCase())
  if (!booking?.code || !booking.startsAt || !booking.endsAt) notFound()
  const status = booking.status as TableStatus
  const open = status === "new" || status === "confirmed"
  const upcoming = open && booking.startsAt > new Date()
  const spot = readServiceArea(dealer.serviceArea)
  const { title, body } = HEADLINE[status]
  const facts: [string, string][] = [
    ["Date", dateLabel(booking.startsAt)],
    ["Time", timeLabel(booking.startsAt)],
    [booking.tables.length > 1 ? "Tables" : "Table", tableNames(booking.tables)],
    ["Guests", String(booking.guests)],
  ]
  const calendar = googleCalendarLink({
    start: booking.startsAt,
    end: booking.endsAt,
    title: `Table at ${dealer.displayName}`,
    description: `${tableNames(booking.tables)}, ${guestsLabel(booking.guests)}. Booking ${booking.code}.\n${tenantUrl(dealer.slug, `/book-table/${booking.code}`)}`,
    location: dealer.displayName,
  })
  return (
    <StorePage className="flex max-w-md flex-col gap-6 pb-28">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      </div>
      <div className={cn("overflow-hidden rounded-3xl border bg-card", !open && status !== "seated" && "opacity-60")}>
        <div className="bg-primary px-6 py-5 text-primary-foreground">
          <p className="text-lg font-semibold">{dealer.displayName}</p>
          <p className="text-sm opacity-90">{booking.tables[0]?.area}</p>
        </div>
        <dl className="grid grid-cols-2 gap-5 px-6 py-5">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="relative border-t border-dashed px-6 py-5 text-center">
          <span aria-hidden className="absolute -top-3 -left-3 size-6 rounded-full border bg-store" />
          <span aria-hidden className="absolute -top-3 -right-3 size-6 rounded-full border bg-store" />
          <p className="text-xs text-muted-foreground">Booking code</p>
          <p className="font-mono text-3xl font-bold tracking-[0.2em]">{booking.code}</p>
          <p className="mt-1 text-sm text-muted-foreground">{booking.name}</p>
        </div>
      </div>
      {upcoming ? (
        <div className="grid gap-2">
          <a href={calendar} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" /> Add to Google Calendar
          </a>
          {spot ? (
            <a href={mapsUrl(spot.lat, spot.lng)} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
              <HugeiconsIcon icon={Location01Icon} strokeWidth={2} data-icon="inline-start" /> Directions
            </a>
          ) : null}
          {dealer.phone ? (
            <a href={`tel:${dealer.phone}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
              <HugeiconsIcon icon={Call02Icon} strokeWidth={2} data-icon="inline-start" /> Call the restaurant
            </a>
          ) : null}
          <CancelTable code={booking.code} themeVars={themeToCssVars(dealer.theme) as CSSProperties} />
        </div>
      ) : (
        <Link href="/book-table" className={cn(buttonVariants({ size: "lg" }))}>Book another table</Link>
      )}
    </StorePage>
  )
}

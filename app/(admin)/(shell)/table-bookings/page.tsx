import { cookies } from "next/headers"
import Link from "next/link"
import { asc, desc, gte, lt } from "drizzle-orm"

import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { AddBookingButton } from "@/components/tables/booking-sheet"
import { type TableBookingRow, TableBookingsGrid } from "@/components/tables/bookings-grid"
import { TablesView } from "@/components/tables/tables-view"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { requireIndustry } from "@/lib/core/guards"
import { tableBookings } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { istDate, istMoment } from "@/lib/experts/slots"
import { summariseHours } from "@/lib/hours"
import { TABLES_VIEW_COOKIE, readTablesView } from "@/lib/tables/live"
import { guestsLabel, tableNames } from "@/lib/tables/plan"
import { type TableStatus, holdsTable } from "@/lib/tables/status"
import { type TableBooking, loadLiveFloor } from "@/lib/tables/store"
import { cn } from "@/lib/utils"
import { Settings02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "Table bookings" }
export const dynamic = "force-dynamic"

const toRow = (b: TableBooking): TableBookingRow => ({
  id: b.id,
  name: b.name,
  phone: b.phone,
  guests: b.guests,
  note: b.note,
  date: b.bookingDate,
  time: b.bookingTime,
  start: b.startsAt?.getTime() ?? null,
  when: (b.startsAt ?? new Date(istMoment(b.bookingDate, b.bookingTime) ?? b.createdAt)).toISOString(),
  code: b.code ?? "",
  tables: b.tables,
  tableText: tableNames(b.tables),
  status: b.status as TableStatus,
})

export default async function TableBookingsPage() {
  const { dealer } = await requireIndustry("restaurants")
  const db = scopedDb(dealer.id)
  const today = istDate(new Date().getTime())
  const [ahead, past, floor] = await Promise.all([
    db.tableBookings.select(gte(tableBookings.bookingDate, today), { orderBy: [asc(tableBookings.bookingDate), asc(tableBookings.bookingTime)], limit: 500 }),
    db.tableBookings.select(lt(tableBookings.bookingDate, today), { orderBy: [desc(tableBookings.bookingDate), desc(tableBookings.bookingTime)], limit: 300 }),
    loadLiveFloor(dealer),
  ])
  const rows = [...ahead, ...past].map(toRow)
  const tonight = ahead.filter((b) => b.bookingDate === today && holdsTable(b.status))
  const seating = floor.tables.length > 0
  const list = rows.length === 0 ? <EmptyState title="No bookings yet" body="Bookings from your Book table page appear here." /> : <TableBookingsGrid rows={rows} />
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Table bookings" description={tonight.length ? `Today: ${tonight.length} ${tonight.length === 1 ? "booking" : "bookings"}, ${guestsLabel(tonight.reduce((n, b) => n + b.guests, 0))}.` : "No bookings today yet."}>
        <Link href="/table-bookings/tables" className={cn(buttonVariants({ variant: "outline" }))}><HugeiconsIcon icon={Settings02Icon} strokeWidth={2} data-icon="inline-start" />Tables and rules</Link>
        {seating ? <AddBookingButton /> : null}
      </PageHeader>
      {!seating ? (
        <Alert>
          <AlertTitle>Let guests pick their own table</AlertTitle>
          <AlertDescription>
            <Link href="/table-bookings/tables" className="underline">Add your tables</Link> and guests choose a time and a table on your site, like cinema seats. Until then they can only send a request, and you call to confirm.
          </AlertDescription>
        </Alert>
      ) : !summariseHours(dealer.businessHours) ? (
        <Alert variant="destructive">
          <AlertTitle>Guests cannot pick a table yet</AlertTitle>
          <AlertDescription><Link href="/settings/hours" className="underline">Set your opening hours</Link> so your booking page has times to offer.</AlertDescription>
        </Alert>
      ) : null}
      {seating ? <TablesView floor={floor} initialView={readTablesView((await cookies()).get(TABLES_VIEW_COOKIE)?.value)} list={list} /> : list}
    </div>
  )
}

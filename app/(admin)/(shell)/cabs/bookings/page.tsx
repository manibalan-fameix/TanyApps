import { SegmentLink, Segments } from "@/components/admin/segments"
import Link from "next/link"

import { PageHeader, EmptyState } from "@/components/restaurant/page-header"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { SimpleTable } from "@/components/data-table/simple-table"
import { INBOX_LABEL, INBOX_TABS, isInboxTab, loadInbox } from "@/lib/cabs/booking-admin-data"
import { formatPaise } from "@/lib/cabs/money"
import { OPERATOR_STATUS, STATUS_TONE } from "@/lib/cabs/trip-labels"
import { effectiveTotalPaise } from "@/lib/cabs/trips"
import { requireIndustry } from "@/lib/core/guards"
import { scopedDb } from "@/lib/db/scoped"
import { cn } from "@/lib/utils"
import { Add01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "Bookings" }
export const dynamic = "force-dynamic"

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso))

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { dealer } = await requireIndustry("cabs")
  const q = (await searchParams).tab
  const tab = isInboxTab(q) ? q : "new"
  const { rows, counts } = await loadInbox(scopedDb(dealer.id), tab, new Date())
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Bookings" description="Requests from your website and bookings you take yourself.">
        <Link href="/cabs/bookings/new" className={cn(buttonVariants())} data-testid="new-manual-booking"><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />New booking</Link>
      </PageHeader>
      <div className="app-chips -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Segments label="Booking views">
          {INBOX_TABS.map((t) => (
            <SegmentLink key={t} href={`/cabs/bookings?tab=${t}`} active={t === tab} testId={`inbox-${t}`}>
              {INBOX_LABEL[t]}
              <span className="ml-1.5 tabular-nums opacity-70">{counts[t]}</span>
            </SegmentLink>
          ))}
        </Segments>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Nothing here" body={tab === "new" ? "New requests from customers appear here the moment they are made." : "No bookings in this view."} />
      ) : (
        <div>
          <SimpleTable
          columns={[{ title: "Code" }, { title: "Pickup" }, { title: "Trip" }, { title: "Customer" }, { title: "Fare" }, { title: "Status" }]}
          rows={rows.map((r) => ({
            id: r.id,
            testId: `booking-row-${r.code}`,
            cells: [
              <Link key="code" href={`/cabs/bookings/${r.id}`} className="font-mono font-semibold underline-offset-4 hover:underline">{r.code}</Link>,
              <span key="when" className="whitespace-nowrap">{when(r.startAt)}</span>,
              <span key="trip">
                <span className="font-medium">{[r.pickup, r.drop].filter(Boolean).join(" → ")}</span>
                <br />
                <span className="text-xs text-muted-foreground">{r.className} · {r.pax} pax</span>
              </span>,
              <span key="who">
                {r.customerName || "—"}
                <br />
                <span className="text-xs text-muted-foreground">{r.customerPhone}</span>
              </span>,
              <span key="fare" className="tabular-nums">{formatPaise(effectiveTotalPaise(r))}</span>,
              <Badge key="status" variant={STATUS_TONE[r.status]}>{OPERATOR_STATUS[r.status]}</Badge>,
            ],
          }))}
        />
        </div>
      )}
    </div>
  )
}

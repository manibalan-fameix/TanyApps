import Link from "next/link"

import { PageHeader, EmptyState } from "@/components/restaurant/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SimpleTable } from "@/components/data-table/simple-table"
import { loadCustomers } from "@/lib/cabs/booking-admin-data"
import { requireIndustry } from "@/lib/core/guards"
import { scopedDb } from "@/lib/db/scoped"
import { Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "Customers" }
export const dynamic = "force-dynamic"

const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)) : "—")

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { dealer } = await requireIndustry("cabs")
  const q = ((await searchParams).q ?? "").slice(0, 60)
  const rows = await loadCustomers(scopedDb(dealer.id), q)
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Customers" description="People who have booked with you, or whom you have booked for." />
      <form className="flex max-w-md gap-2" action="/cabs/customers">
        <Input name="q" defaultValue={q} placeholder="Name or full mobile number" aria-label="Search customers" className="bg-card" />
        <Button type="submit" variant="outline"><HugeiconsIcon icon={Search01Icon} strokeWidth={2} data-icon="inline-start" />Search</Button>
      </form>
      {rows.length === 0 ? (
        <EmptyState title={q ? "No match" : "No customers yet"} body={q ? "Try the full 10-digit mobile number, or part of the name." : "Customers appear here after their first booking."} />
      ) : (
        <div>
          <SimpleTable
          searchable={false}
          columns={[{ title: "Name" }, { title: "Mobile" }, { title: "Bookings" }, { title: "Last pickup" }, { title: "Joined" }]}
          rows={rows.map((c) => ({
            id: c.id,
            cells: [
              <span key="name">
                <Link href={`/cabs/customers/${c.id}`} className="font-medium underline-offset-4 hover:underline">{c.name || "—"}</Link>
                {c.verified ? null : <Badge variant="secondary" className="ml-2">Not verified</Badge>}
              </span>,
              c.phone,
              <span key="trips" className="tabular-nums">{c.trips}</span>,
              day(c.lastTripAt),
              day(c.joinedAt),
            ],
          }))}
        />
        </div>
      )}
    </div>
  )
}

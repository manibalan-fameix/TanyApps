import { peopleWord } from "@/lib/verticals/terms"
import { desc } from "drizzle-orm"

import { NewSheet } from "@/components/restaurant/new-sheet"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { type CouponRow, CouponsGrid } from "@/components/restaurant/restaurant-grids"
import { coupons } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { takesVisits } from "@/lib/verticals"

export const metadata = { title: "Coupons" }
export const dynamic = "force-dynamic"

export default async function CouponsPage() {
  const { dealer, manages } = await requireRestaurant()
  const all = await scopedDb(dealer.id).coupons.select(undefined, { orderBy: [desc(coupons.createdAt)] })
  const now = new Date()
  const visits = takesVisits(dealer.industry)
  const rows: CouponRow[] = all.map((c) => ({
    id: c.id,
    code: c.code,
    offer: c.kind === "percent" ? `${c.value}% off${c.maxDiscount ? ` up to ₹${c.maxDiscount}` : ""}` : `₹${c.value} off`,
    minOrder: c.minOrder,
    used: c.usedCount,
    expires: c.expiresAt ? c.expiresAt.toISOString() : null,
    status: c.expiresAt && c.expiresAt < now ? "expired" : c.isActive ? "active" : "paused",
  }))
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Coupons" description={visits ? "Customers enter a code when they book. The discount is checked again when the booking is placed." : `${peopleWord(dealer.industry)} enter a code at checkout. The discount is checked again when they place the order.`}>
        {manages ? <NewSheet kind="coupon" visits={visits} people={peopleWord(dealer.industry)} /> : null}
      </PageHeader>
      {rows.length === 0 ? <EmptyState title="No coupons yet" body="Create a code like WELCOME10 to bring customers back." /> : <CouponsGrid rows={rows} owner={manages} />}
    </div>
  )
}

import Link from "next/link"
import { desc, eq, gte, inArray } from "drizzle-orm"
import { Add01Icon, ArrowUpRight01Icon, Calendar03Icon, Mail01Icon, Package01Icon, Restaurant01Icon, ShoppingBag01Icon, StarIcon, ToolsIcon, UserMultiple02Icon, Wallet01Icon } from "@hugeicons/core-free-icons"

import { RestaurantCharts } from "@/components/restaurant/restaurant-charts"
import { StatCard, type StatCardProps } from "@/components/dashboard/stat-card"
import { HomeTiles } from "@/components/app/home-tiles"
import { WelcomeDialog } from "@/components/dashboard/welcome-dialog"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { billingState, effectivePlanKey } from "@/lib/billing/state"
import { enquiries, orders, reviews, type dealers } from "@/lib/db/schema"
import { expireUnpaidOrders } from "@/lib/restaurant/payments"
import { scopedDb } from "@/lib/db/scoped"
import { siteUrl } from "@/lib/tenant/domains"
import { type PlanKey, PLANS } from "@/lib/plans"
import { menuItemLimit } from "@/lib/restaurant/menu"
import { FULFILMENT_LABEL, type Fulfilment } from "@/lib/restaurant/settings"
import { statusLabel, workKind, type OrderStatus } from "@/lib/restaurant/orders"
import { visitLabel } from "@/lib/experts/slots"
import { activeAppointments } from "@/lib/experts/store"
import { countBy, dailyOrders, startOfDayIst, summariseOrders, topDishes } from "@/lib/restaurant/stats"
import { summariseCustomers } from "@/lib/restaurant/customers"
import { cn } from "@/lib/utils"
import { pageName, storeTerms } from "@/lib/verticals/terms"
import { HugeiconsIcon } from "@hugeicons/react"

const DAYS = 30
const n = (v: number) => v.toLocaleString("en-IN")
const money = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${n(v)}`)
const isRecent = (created: Date) => Date.now() - created.getTime() < 7 * 86_400_000

/** A professional's next visits, soonest first, from the one in progress onwards. */
async function upcomingVisits(db: ReturnType<typeof scopedDb>) {
  const now = Date.now()
  const next = (await activeAppointments(db, new Date(now), new Date(now + 90 * 86_400_000))).flatMap((a) => (a.orderId && a.endsAt.getTime() > now ? [{ ...a, orderId: a.orderId }] : [])).slice(0, 8)
  if (!next.length) return []
  const booked = new Map((await db.orders.select(inArray(orders.id, next.map((a) => a.orderId)))).map((o) => [o.id, o]))
  return next
    .flatMap((a) => {
      const o = booked.get(a.orderId)
      // A booking still being paid for holds its time, but is not a visit yet.
      return o && o.status !== "pending_payment" && o.status !== "completed" ? [{ id: o.id, name: o.customerName, when: visitLabel(a.startsAt, a.endsAt), services: o.lines.map((l) => l.name).join(", "), status: o.status as OrderStatus }] : []
    })
    .slice(0, 5)
}

/** Same layout as the motors dashboard: welcome row, stat cards, charts, list cards, plan and page cards. */
export async function RestaurantDashboard({ dealer, role }: { dealer: typeof dealers.$inferSelect; role: string }) {
  const db = scopedDb(dealer.id)
  const since = new Date(startOfDayIst(new Date()).getTime() - (DAYS - 1) * 86_400_000)
  await expireUnpaidOrders(dealer.id)
  const [dishes, allRecent, newEnquiries, pendingReviews] = await Promise.all([
    db.menuItems.count(),
    db.orders.select(gte(orders.createdAt, since), { orderBy: [desc(orders.createdAt)], limit: 2000 }),
    db.enquiries.count(eq(enquiries.status, "new")),
    db.reviews.count(eq(reviews.status, "pending")),
  ])
  // An online order nobody has paid for yet is not on the list.
  const recent = allRecent.filter((o) => o.status !== "pending_payment")
  const plan = effectivePlanKey(dealer) as PlanKey
  const limit = menuItemLimit(plan, dealer.industry)
  const t = storeTerms(dealer.industry, dealer.businessType)
  const shop = dealer.industry === "retail"
  const work = workKind(dealer.industry)
  const visits = t.visits
  // Work done online has no appointments, so the latest bookings show instead of the next visits.
  const calendar = visits && !t.online
  const upcoming = calendar ? await upcomingVisits(db) : []
  const billing = billingState(dealer)
  const stats = summariseOrders(recent)
  const customers = summariseCustomers(recent)
  const publicUrl = await siteUrl(dealer.slug)
  const billingNote =
    billing.phase === "trial"
      ? `Free trial · ${billing.daysLeft} ${billing.daysLeft === 1 ? "day" : "days"} left`
      : billing.phase === "suspended"
        ? "Offline · add payment"
        : billing.cancelling
          ? "Cancelled"
          : billing.phase === "grace"
            ? "Payment pending"
            : null

  const kpis: StatCardProps[] = [
    { icon: ShoppingBag01Icon, label: visits ? "New bookings" : "New orders", value: String(stats.fresh), pill: `${stats.open} open`, href: "/orders" },
    { icon: Wallet01Icon, label: "Today's sales", value: money(stats.todayRevenue), pill: `${stats.todayOrders} ${stats.todayOrders === 1 ? (visits ? "booking" : "order") : visits ? "bookings" : "orders"}`, href: "/orders" },
    { icon: Wallet01Icon, label: "Last 7 days", value: money(stats.weekRevenue) },
    {
      icon: visits ? ToolsIcon : shop ? Package01Icon : Restaurant01Icon,
      label: `${t.Items} listed`,
      value: limit === null ? String(dishes) : `${dishes} / ${limit}`,
      pill: limit === null ? "Unlimited" : undefined,
      progress: limit === null ? undefined : (dishes / limit) * 100,
      href: "/menu",
    },
    { icon: UserMultiple02Icon, label: `${shop || visits ? "Customers" : "Guests"} · ${DAYS} days`, value: String(customers.length), pill: `${customers.filter((c) => c.orders > 1).length} returning`, href: "/customers" },
    { icon: StarIcon, label: "Reviews to approve", value: String(pendingReviews), pill: newEnquiries ? `${newEnquiries} new ${newEnquiries === 1 ? "message" : "messages"}` : undefined, href: "/reviews" },
  ]

  const top = topDishes(recent, 6)

  return (
    <div className="flex w-full flex-col gap-6">
      <WelcomeDialog
        dealerId={dealer.id}
        isNew={isRecent(dealer.createdAt)}
        name={dealer.displayName}
        planLabel={PLANS[plan].label}
        maxLiveCars={PLANS[plan].maxLiveCars}
        free={billing.phase === "free"}
        industry={dealer.industry}
        businessType={dealer.businessType}
        menuLimit={limit}
      />
      <HomeTiles add={{ title: `Add ${t.item}`, href: "/menu/new" }} publicUrl={publicUrl} />
      <div className="flex flex-wrap items-center justify-between gap-3 max-md:hidden">
        <div>
          <h1 className="type-welcome">Welcome, {dealer.displayName}</h1>
        </div>
        <div className="flex gap-2">
          <a href={publicUrl} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }))}>
            Open my {pageName(dealer.industry)} page
          <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></a>
          <Link href="/menu/new" className={cn(buttonVariants())}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
            Add {t.item === "dish" ? "a dish" : `a ${t.item}`}
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((k) => (
          <StatCard key={k.label} {...k} />
        ))}
      </div>

      <RestaurantCharts
        days={DAYS}
        daily={dailyOrders(recent, DAYS)}
        statuses={countBy(recent, (o) => statusLabel(o.status as OrderStatus, work))}
        dishes={top.map((d) => ({ name: d.name, qty: d.qty }))}
        work={work}
        types={countBy(recent, (o) => FULFILMENT_LABEL[o.fulfilment as Fulfilment] ?? o.fulfilment).map((c) => ({ key: c.key, count: c.count }))}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>{calendar ? "Your calendar" : "Latest activity"}</CardDescription>
            <CardTitle>{calendar ? "Next visits" : visits ? "Recent bookings" : "Recent orders"}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y text-sm">
            {calendar ? (
              upcoming.length === 0 ? (
                <p className="text-muted-foreground">No visits coming up. Share your booking page link to get started.</p>
              ) : (
                upcoming.map((v) => (
                  <Link key={v.id} href={`/orders/${v.id}`} className="flex items-center justify-between gap-3 py-2 hover:underline">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{v.name}</p>
                      <p className="truncate text-muted-foreground">
                        {v.when} · {v.services}
                      </p>
                    </div>
                    <Badge variant={v.status === "new" ? "default" : "secondary"}>{statusLabel(v.status, work)}</Badge>
                  </Link>
                ))
              )
            ) : recent.length === 0 ? (
              <p className="text-muted-foreground">No {visits ? "bookings" : "orders"} yet. Share your {pageName(dealer.industry)} link to get started.</p>
            ) : (
              recent.slice(0, 5).map((o) => (
                <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 py-2 hover:underline">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{o.customerName}</p>
                    <p className="truncate text-muted-foreground">
                      {o.code} · {visits ? o.lines.map((l) => l.name).join(", ") : `${o.lines.reduce((s, l) => s + l.qty, 0)} items`} · {money(o.total)}
                    </p>
                  </div>
                  <Badge variant={o.status === "new" ? "default" : "secondary"}>{statusLabel(o.status as OrderStatus, work)}</Badge>
                </Link>
              ))
            )}
            <Link href={calendar ? "/calendar" : "/orders"} className="pt-3 font-medium underline">
              {calendar ? "Open my calendar" : visits ? "See all bookings" : "See all orders"}
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Needs attention</CardDescription>
            <CardTitle>Open inbox</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y text-sm">
            {[
              { icon: visits ? Calendar03Icon : ShoppingBag01Icon, label: visits ? "Bookings waiting for you" : "Orders waiting for you", value: stats.fresh, href: "/orders" },
              { icon: StarIcon, label: "Reviews waiting for approval", value: pendingReviews, href: "/reviews" },
              { icon: Mail01Icon, label: "New messages", value: newEnquiries, href: "/enquiries" },
            ].map((r) => (
              <Link key={r.label} href={r.href} className="flex items-center justify-between gap-3 py-2 hover:underline">
                <span className="font-medium">{r.label}</span>
                <Badge variant={r.value > 0 ? "live" : "secondary"}>{r.value}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>Plan</CardDescription>
            <CardTitle className="flex items-center gap-2">
              {PLANS[plan].label}
              <Badge variant="secondary">{role}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {billingNote ? <p className="text-muted-foreground">{billingNote}</p> : null}
            <Link href="/settings/billing" className="font-medium underline">
              Manage billing
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Your public page</CardDescription>
            <CardTitle className="text-base font-medium break-all">{publicUrl}</CardTitle>
          </CardHeader>
        </Card>
      </div>
    </div>
  )
}

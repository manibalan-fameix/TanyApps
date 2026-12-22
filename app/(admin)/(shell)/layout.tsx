import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"

import { ConnectionBar } from "@/components/app/connection-bar"
import { AppInstaller } from "@/components/app/install-app"
import { NavProgress } from "@/components/app/nav-progress"
import { PushKeeper } from "@/components/app/push-alerts"
import { PhoneProvider } from "@/components/app/phone"
import { AdminMobileNav } from "@/components/admin/mobile-nav"
import { AdminTopBar } from "@/components/admin/top-bar"
import { eq, sql } from "drizzle-orm"

import { OrderAlertsProvider } from "@/components/restaurant/order-alerts"
import { PullToRefresh } from "@/components/pull-to-refresh"
import { UploadProvider } from "@/components/capture/upload-provider"
import { AppSidebar } from "@/components/app-sidebar"
import type { RecentCar } from "@/components/nav-projects"
import { SheetDock } from "@/components/ui/sheet"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { addableProducts } from "@/lib/auth/businesses"
import { copy } from "@/lib/copy"
import { getDealerContext } from "@/lib/auth/context"
import { recentCarLabel } from "@/lib/cars/title"
import { cars, leads } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { siteUrl } from "@/lib/tenant/domains"
import Link from "next/link"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { IndustryKey } from "@/lib/industries"
import { billingState, effectivePlanKey } from "@/lib/billing/state"
import { bookingsBanner, bookingsUsage } from "@/lib/cabs/limits"
import { monthlyBookingCount, recordBookingsThreshold } from "@/lib/cabs/usage"
import { isOrderIndustry, takesVisits, worksOnline } from "@/lib/verticals"
import { getVertical } from "@/lib/verticals"

const DEMO_CARS = [
  { id: "demo-1", year: 2017, regPrefix: "tn11", shortCode: "k7x2m" },
  { id: "demo-2", year: 2019, regPrefix: "tn09", shortCode: "p4d8q" },
  { id: "demo-3", year: 2015, regPrefix: "tn22", shortCode: "w3n6r" },
]

// Signed-in area. Authorization happens here on the server, not in the proxy.
export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") redirect("/login")
  if (ctx.status === "no-dealer") redirect("/onboarding")
  // One phone number can run several products: confirm which one to open before showing any dashboard.
  if (ctx.needsProductChoice) redirect("/choose-product")

  const dealerName = ctx.status === "ok" ? ctx.dealer.displayName : copy.brand.name
  const planLabel = ctx.status === "ok" ? ctx.plan.label : ""
  const publicUrl = ctx.status === "ok" ? await siteUrl(ctx.dealer.slug) : "/"
  const user = { name: ctx.user.name ?? "", email: ctx.user.email ?? "" }

  let recentCars: RecentCar[] = []
  if (ctx.status === "ok") {
    const rows = !ctx.dealerInDb
      ? DEMO_CARS
      : await scopedDb(ctx.dealer.id).cars.select(undefined, { orderBy: [sql`${cars.listedAt} desc nulls last`], limit: 4 })
    // Only id, year, plate prefix and short code go to the client. Never the encrypted reg number.
    // Drafts may have no year or plate yet: never print "null", fall back to the Cars list's own label.
    recentCars = rows.map((c) => ({
      id: c.id,
      name: recentCarLabel(c.year, c.regPrefix, copy.admin.cars.untitled),
      shareUrl: `${publicUrl}${c.shortCode}`,
    }))
  }

  const billing = ctx.status === "ok" && ctx.dealerInDb ? billingState(ctx.dealer) : null
  const page = getVertical(ctx.status === "ok" ? ctx.dealer.industry : null).pageNoun
  const banner =
    billing?.phase === "suspended"
      ? { title: `Your ${page} is offline`, body: "Your free trial has ended. Add a payment method to bring it back online.", destructive: true }
      : billing?.phase === "grace"
        ? { title: "Payment pending", body: `We could not collect your last payment. Your ${page} stays online for a few days while we retry.`, destructive: false }
        : billing?.paymentIssue
          ? { title: "Your last payment failed", body: `Add a payment method again so your ${page} is not taken offline.`, destructive: true }
          : billing?.cancelling && billing.accessUntil
            ? { title: "Your plan is cancelled", body: `Your ${page} stays online until ${billing.accessUntil.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, then goes offline.`, destructive: false }
        : billing?.phase === "trial" && !billing.hasPaymentMethod && billing.daysLeft <= 7
          ? { title: `${billing.daysLeft} ${billing.daysLeft === 1 ? "day" : "days"} left in your free trial`, body: `Add a payment method to keep your ${page} online. You are not charged until the trial ends.`, destructive: false }
          : null

  // Cab operators see how much of the month's bookings allowance is used. It is a soft limit: customers are never turned away.
  let cabsBanner: ReturnType<typeof bookingsBanner> = null
  if (ctx.status === "ok" && ctx.dealerInDb && ctx.dealer.industry === "cabs") {
    const now = new Date()
    const db = scopedDb(ctx.dealer.id)
    const usage = bookingsUsage(await monthlyBookingCount(db, now), effectivePlanKey(ctx.dealer))
    cabsBanner = bookingsBanner(usage)
    await recordBookingsThreshold(db, usage, now).catch(() => false)
  }

  const restaurant = ctx.status === "ok" && isOrderIndustry(ctx.dealer.industry)
  // Showrooms get a bell too: it counts enquiries nobody has picked up yet. Only the number leaves the server.
  const newLeads =
    ctx.status === "ok" && ctx.dealer.industry === "motors"
      ? ctx.dealerInDb
        ? await scopedDb(ctx.dealer.id).leads.count(eq(leads.status, "new")).catch(() => 0)
        : 0
      : null
  const switcher =
    ctx.status === "ok" && ctx.businesses
      ? {
          active: { id: ctx.dealer.id, name: ctx.dealer.displayName, industry: ctx.dealer.industry, logoUrl: ctx.dealer.logoUrl },
          businesses: ctx.businesses,
          addable: addableProducts(ctx.businesses, ctx.user.email),
          canAddBranch: ctx.role === "owner" && ctx.dealerInDb,
        }
      : undefined
  const industry = ctx.status === "ok" ? (ctx.dealer.industry as IndustryKey) : undefined
  const online = ctx.status === "ok" && worksOnline(ctx.dealer.industry, ctx.dealer.businessType)
  // The menu stays collapsed or open between visits (the cookie is written by SidebarProvider).
  const menuOpen = (await cookies()).get("sidebar_state")?.value !== "false"
  const shell = (
    // Wix-style frame: a white bar across the full width on top, the white sidebar below it on the left, the grey page on the right.
    // --header-height drops the fixed desktop sidebar below the bar (the pattern from shadcn's sidebar-16 block).
    <SidebarProvider data-backend="" defaultOpen={menuOpen} data-store-backend="" className="flex flex-col [--header-height:--spacing(14)] md:[--header-height:--spacing(12)]">
      <header className="sticky top-0 z-30 w-full shrink-0 border-b border-border bg-card pt-[var(--safe-area-inset-top)] md:pt-0">
        <AdminTopBar
          industry={industry}
          online={online}
          dealerName={dealerName}
          publicUrl={publicUrl}
          user={user}
          switcher={switcher ? { ...switcher, planLabel } : undefined}
          showUpgrade={billing?.phase === "free" || billing?.phase === "trial"}
          orderAlerts={restaurant}
          newLeads={newLeads}
        />
        <ConnectionBar />
      </header>
      <div className="flex flex-1">
      <AppSidebar className="md:top-(--header-height) md:h-[calc(100svh-var(--header-height))]!" switcher={switcher} dealerName={dealerName} dealerLogoUrl={ctx.status === "ok" ? ctx.dealer.logoUrl : null} planLabel={planLabel} publicUrl={publicUrl} user={user} recentCars={recentCars} industry={industry} online={online} />
      {/* Store backend canvas: a grey page with white cards in a centred column (layout borrowed from the Wix dashboard). */}
      <SidebarInset className="min-w-0 bg-(--backend-canvas)">
        {/* Uploads run for the whole admin session, so they carry on while the dealer navigates. */}
        <UploadProvider>
          <div data-backend-column className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-4 p-4 pt-4 pb-[calc(1.5rem+var(--safe-area-inset-bottom))] md:gap-6 md:px-10 md:pt-8 md:pb-12">
            {banner ? (
              <Alert variant={banner.destructive ? "destructive" : "default"}>
                <AlertTitle>{banner.title}</AlertTitle>
                <AlertDescription>
                  {banner.body}{" "}
                  <Link href="/settings/billing" className="font-medium underline">
                    Open billing
                  </Link>
                </AlertDescription>
              </Alert>
            ) : null}
            {cabsBanner ? (
              <Alert variant={cabsBanner.tone === "destructive" ? "destructive" : "default"}>
                <AlertTitle>{cabsBanner.title}</AlertTitle>
                <AlertDescription>
                  {cabsBanner.body}{" "}
                  <Link href="/settings/billing" className="font-medium underline">
                    See plans
                  </Link>
                </AlertDescription>
              </Alert>
            ) : null}
            {children}
          </div>
        </UploadProvider>
      </SidebarInset>
      </div>
      <PullToRefresh />
      <NavProgress />
      <AppInstaller />
      {(restaurant || newLeads !== null) && ctx.status === "ok" && ctx.dealerInDb ? <PushKeeper shopId={ctx.dealer.id} /> : null}
      <AdminMobileNav industry={industry} online={online} />
    </SidebarProvider>
  )
  // Restaurants hear about new orders on every page, not only on the Orders screen.
  const onPhone = /Mobi/.test((await headers()).get("user-agent") ?? "")
  return (
    <PhoneProvider guess={onPhone}>
      <SheetDock>{restaurant ? <OrderAlertsProvider visits={ctx.status === "ok" && takesVisits(ctx.dealer.industry)}>{shell}</OrderAlertsProvider> : shell}</SheetDock>
    </PhoneProvider>
  )
}

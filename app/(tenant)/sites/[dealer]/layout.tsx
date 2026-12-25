import { headers } from "next/headers"
import { siteUrl } from "@/lib/tenant/domains"
import { pilotEnabled, canIndex } from "@/lib/seo/policy"
import type { CSSProperties, ReactNode } from "react"
import type { Viewport } from "next"
import { notFound } from "next/navigation"

import { CabsShell } from "@/components/cabs/tenant/shell"
import { ShowroomShell } from "@/components/motos/store/shell"
import { loadShowroomListing } from "@/lib/cars/storefront"
import { StoreShell } from "@/components/restaurant/store/shell"
import { PullToRefresh } from "@/components/pull-to-refresh"
import { Toaster } from "@/components/ui/toaster"
import { TenantMobileNav } from "@/components/tenant/mobile-nav"
import { DemoStrip } from "@/components/tenant/demo-strip"
import { currentLang } from "@/lib/cabs/lang-server"
import { getStoreT, storeLocale } from "@/lib/i18n/server"
import { currentCustomer } from "@/lib/core/login/customer"
import { getVertical } from "@/lib/verticals"
import { linkPreview } from "@/lib/share/preview"
import { buttonVariants } from "@/components/ui/button"
import { BRANCHES_PATH, canHaveBranches } from "@/lib/dealers/branches"
import { brandPage } from "@/lib/tenant/branches"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { themeToCssVars } from "@/lib/theme/tokens"
import { isOrderIndustry } from "@/lib/verticals"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ dealer: string }>
}) {
  const dealer = await getPublicDealer((await params).dealer)
  if (dealer?.seoEnrolled && dealer.suspended) return { title: "Unavailable", robots: { index: false } }
  const path = ((await headers()).get("x-tany-catalogue-path") ?? "/").split("?")[0]
  const publicPath = path === "/" || path === "/menu" || /^\/dish\/[a-f0-9-]+$/.test(path)
  return dealer
    ? {
        ...(pilotEnabled(dealer) ? {robots:{index:canIndex() && publicPath}, ...(path === "/" ? {alternates:{canonical:await siteUrl(dealer.slug)}} : {})} : {}),
        title: {
          default: dealer.displayName,
          template: `%s | ${dealer.displayName}`,
        },
        ...linkPreview(dealer.slug, { title: dealer.displayName, siteName: dealer.displayName, description: dealer.city, image: dealer.logoUrl }),
        // A cab operator's customers can keep the site on their phone; the app-wide manifest is for the dashboard.
        // The home-screen icon is the business's own logo, not the Tany one (iPhones read the apple-touch-icon link, not the manifest).
        ...(dealer.industry === "cabs" || isOrderIndustry(dealer.industry)
          ? { manifest: "/pwa-manifest", icons: { icon: "/pwa-icon?size=192&v=2", apple: [{ url: "/pwa-icon?size=180&v=2", sizes: "180x180", type: "image/png" }] } }
          : {}),
      }
    : {}
}

// A restaurant's brand-coloured header runs up to the screen edge, so the browser's own bar (status bar / address bar) takes the same colour.
export async function generateViewport({ params }: { params: Promise<{ dealer: string }> }): Promise<Viewport> {
  const dealer = await getPublicDealer((await params).dealer)
  return dealer && isOrderIndustry(dealer.industry) && dealer.theme.primary ? { themeColor: dealer.theme.primary } : {}
}

// Buyer surface: server-rendered, tokens only. The dealer's theme is injected as CSS custom
// properties on this wrapper, overriding the preset for this subtree. Admin never sees them.
export default async function TenantLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ dealer: string }>
}) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer) notFound()
  const vertical = getVertical(dealer.industry)
  // A vertical whose public pages are not built yet has no site to show.
  if (!vertical.adminReady) notFound()
  const path = ((await headers()).get("x-tany-catalogue-path") ?? "/").split("?")[0]
  const brand = canHaveBranches(dealer.industry) ? await brandPage(dealer.id) : null
  // The brand's page stands apart from the shop: no cart, menu or location pop-up of a branch the customer has not chosen. It stays up
  // when this branch is offline, so the brand's address still leads to the others.
  const choosing = path === BRANCHES_PATH && brand !== null
  if (dealer.suspended && !choosing) {
    if (dealer.seoEnrolled) notFound()
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-2 p-6 text-center">
        <h1 className="text-xl font-semibold">{dealer.displayName}</h1>
        <p className="text-sm text-muted-foreground">This showroom is temporarily unavailable. Please check back soon.</p>
        {brand ? <a href={BRANCHES_PATH} className={buttonVariants({ variant: "outline" })}>{(await getStoreT())("Our branches")}</a> : null}
      </main>
    )
  }

  const t = await getStoreT()
  return (
    <div
      data-tenant={dealer.slug}
      data-store-soft={vertical.key === "experts" ? "" : undefined}
      lang={isOrderIndustry(vertical.key) ? await storeLocale() : undefined}
      style={{ ...themeToCssVars(dealer.theme), ...(dealer.profile?.demo === true ? { "--demo-top": "1.75rem" } : {}) } as CSSProperties}
      className="flex min-h-svh flex-col bg-store text-foreground"
    >
      {/* A sample shop made to show a business what Tany would look like for them. Switched on by hand in its profile data. */}
      {dealer.profile?.demo === true ? <DemoStrip text={t("Demo prepared by Tany. No real payments are taken.")} /> : null}
      <div className="flex-1">
        {choosing ? (
          children
        ) : isOrderIndustry(vertical.key) ? (
          <StoreShell dealer={dealer}>{children}</StoreShell>
        ) : vertical.key === "cabs" ? (
          <CabsShell dealer={dealer} lang={await currentLang()} signedIn={Boolean(await currentCustomer(dealer.id))}>{children}</CabsShell>
        ) : vertical.key === "motors" ? (
          <ShowroomShell dealer={dealer} listing={await loadShowroomListing(dealer.id)}>{children}</ShowroomShell>
        ) : (
          children
        )}
      </div>
      <PullToRefresh />
      <Toaster />
      {vertical.tenantMobileNav ? <TenantMobileNav phone={dealer.phone} /> : null}
    </div>
  )
}

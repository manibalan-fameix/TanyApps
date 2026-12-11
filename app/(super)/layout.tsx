import { cookies } from "next/headers"
import Link from "next/link"

import { SuperSearchBox } from "@/components/super/search-box"
import { SuperBreadcrumb } from "@/components/super/super-breadcrumb"
import { SuperMobileNav } from "@/components/super/super-mobile-nav"
import { SuperSidebar } from "@/components/super/super-sidebar"
import { Logo } from "@/components/logo"
import { NavUser } from "@/components/nav-user"
import { PullToRefresh } from "@/components/pull-to-refresh"
import { ThemeProvider } from "@/components/theme-provider"
import { ThemeToggle } from "@/components/theme-toggle"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toaster"
import { TooltipProvider } from "@/components/ui/tooltip"
import { requireSuperAdmin } from "@/lib/super/guard"

export const metadata = {
  title: { default: "Super admin", template: "%s · Super admin" },
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

// The Tany team's own area. Same shell as the dealer admin, but every page is gated on the team list.
export default async function SuperLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { email } = await requireSuperAdmin()
  // The menu stays collapsed or open between visits (the cookie is written by SidebarProvider).
  const menuOpen = (await cookies()).get("sidebar_state")?.value !== "false"
  const user = { name: "Tanyverse team", email }
  return (
    <ThemeProvider>
      <TooltipProvider>
        {/* Same frame as the store backend: full-width white bar, white sidebar below it, grey page with a centred column. */}
        <SidebarProvider
          data-backend=""
          defaultOpen={menuOpen}
          className="flex flex-col [--header-height:--spacing(14)] md:[--header-height:--spacing(12)]"
        >
          <header className="sticky top-0 z-30 w-full shrink-0 border-b border-border bg-card pt-[var(--safe-area-inset-top)] md:pt-0">
            <div className="flex h-(--header-height) w-full items-center gap-1 px-4 md:pl-2">
              <Link
                href="/super"
                aria-label="Super admin home"
                className="mr-3 ml-2 hidden shrink-0 items-center md:flex"
              >
                <Logo className="h-6" />
              </Link>
              <SuperBreadcrumb />
              <div className="ml-auto flex items-center gap-2">
                <SuperSearchBox className="hidden w-72 md:block" />
                <ThemeToggle />
                <div className="hidden items-center md:flex">
                  <NavUser variant="avatar" minimal user={user} />
                </div>
              </div>
            </div>
          </header>
          <div className="flex flex-1">
            <SuperSidebar
              className="md:top-(--header-height) md:h-[calc(100svh-var(--header-height))]!"
              user={user}
            />
            <SidebarInset className="min-w-0 bg-(--backend-canvas)">
              <div
                data-backend-column
                className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-6 p-4 pt-4 pb-[calc(5.5rem+var(--safe-area-inset-bottom))] md:px-10 md:pt-8 md:pb-12"
              >
                {children}
              </div>
            </SidebarInset>
          </div>
          <PullToRefresh />
          <SuperMobileNav />
        </SidebarProvider>
      </TooltipProvider>
      <Toaster />
    </ThemeProvider>
  )
}

"use client"

import Link from "next/link"
import * as React from "react"
import { AddCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { adminNav } from "@/components/admin/nav-config"
import { MenuToggle } from "@/components/admin/sidebar-top-row"
import { PageSearch } from "@/components/admin/top-bar"
import { Logo, LogoIcon, ProductLogo } from "@/components/logo"
import { DEFAULT_INDUSTRY, type IndustryKey } from "@/lib/verticals"
import { NavMain } from "@/components/nav-main"
import { NavProjects, type RecentCar } from "@/components/nav-projects"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { DealerMark } from "@/components/dealer-mark"
import { ProductIcon, ProductSwitcher } from "@/components/product-switcher"
import type { BusinessSummary } from "@/lib/auth/active-business"
import { cn } from "@/lib/utils"

/**
 * Spacing and type of the left menu, as on the Cloudflare dashboard: 14px in from each side, 34px rows 1px apart with 12px
 * padding, 16px icons 10px from 13px medium labels, and sub-pages indented 28px beside a thin guide line. The open page is in the
 * brand colour. Set here, on the admin's menu only, so the shared sidebar component stays as shadcn ships it.
 * The collapsed icon strip keeps its own square buttons and 8px padding.
 */
export const MENU_STYLE = cn(
  "gap-3 [&_[data-sidebar=menu]]:gap-px",
  "[&_[data-sidebar=group]]:px-3.5 group-data-[collapsible=icon]:[&_[data-sidebar=group]]:px-2 [&_[data-sidebar=separator]]:mx-0",
  "[&_[data-sidebar=group-label]]:px-3 [&_[data-sidebar=group-label]]:text-[13px] [&_[data-sidebar=group-label]]:font-medium [&_[data-sidebar=group-label]]:tracking-normal [&_[data-sidebar=group-label]]:text-sidebar-foreground/70",
  // rows (the collapsed icon-only sidebar keeps its own square size)
  "[&_[data-sidebar=menu-button]]:h-[34px] [&_[data-sidebar=menu-button]]:rounded-4xl [&_[data-sidebar=menu-sub-button]]:rounded-4xl [&_[data-sidebar=menu-button]]:gap-2.5 [&_[data-sidebar=menu-button]]:px-3 [&_[data-sidebar=menu-button]]:text-[13px] [&_[data-sidebar=menu-button]]:font-medium",
  "[&_[data-sidebar=menu-button]_svg]:text-sidebar-foreground/70 [&_[data-sidebar=menu-button][data-active]]:font-medium [&_[data-sidebar=menu-button][data-active]_svg]:text-primary",
  // sub-pages: a guide line 19px in, rows starting 28px in, labels under the parent's label
  "[&_[data-sidebar=menu-sub]]:mx-0 [&_[data-sidebar=menu-sub]]:ml-[19px] [&_[data-sidebar=menu-sub]]:translate-x-0 [&_[data-sidebar=menu-sub]]:gap-px [&_[data-sidebar=menu-sub]]:py-0 [&_[data-sidebar=menu-sub]]:pr-0 [&_[data-sidebar=menu-sub]]:pl-2",
  "[&_[data-sidebar=menu-sub-button]]:h-[34px] [&_[data-sidebar=menu-sub-button]]:translate-x-0 [&_[data-sidebar=menu-sub-button]]:px-3 [&_[data-sidebar=menu-sub-button]]:text-[13px] [&_[data-sidebar=menu-sub-button]]:font-medium"
)

// shadcn "sidebar-08" block, populated with the signed-in dealer's data.
export function AppSidebar({
  dealerName,
  dealerLogoUrl,
  planLabel,
  user,
  recentCars,
  industry,
  online = false,
  switcher,
  ...props
}: {
  dealerName: string
  dealerLogoUrl: string | null
  planLabel: string
  user: { name: string; email: string; avatar?: string; named?: boolean }
  recentCars: RecentCar[]
  industry?: IndustryKey
  /** A professional who works online: no calendar, hours or travel range in the menu. */
  online?: boolean
  /** The user's businesses and the products they could add. Absent for sessions that cannot switch (dev demo). */
  switcher?: { active: BusinessSummary; businesses: BusinessSummary[]; addable: IndustryKey[]; canAddBranch?: boolean }
} & React.ComponentProps<typeof Sidebar>) {
  const nav = adminNav(industry ?? DEFAULT_INDUSTRY, online)
  return (
    <Sidebar variant="sidebar" collapsible="icon" {...props}>
      {/* Phones: the business switcher and account menu sit here. Desktop has the switcher in the cell below and the account menu in the top bar. */}
      <SidebarHeader className="md:hidden">
        {switcher ? (
          <ProductSwitcher {...switcher} planLabel={planLabel} />
        ) : (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<Link href="/dashboard" />}>
                <DealerMark name={dealerName} logoUrl={dealerLogoUrl} />
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{dealerName}</span>
                  <span className="truncate text-xs">{planLabel}</span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarHeader>
      {/* Desktop, as on the Cloudflare dashboard: the product logo and business switcher in a cell as high as the top bar, then search. */}
      <div className="flex h-[calc(var(--header-height)+1px)] shrink-0 items-center gap-2 border-b border-sidebar-border px-3.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2 max-md:hidden">
        <Link href="/dashboard" aria-label="Dashboard" className="flex shrink-0 items-center">
          {industry ? <ProductIcon industry={industry} className="size-8" /> : <LogoIcon className="size-8 rounded-lg" />}
        </Link>
        <div className="flex min-w-0 flex-1 group-data-[collapsible=icon]:hidden [&_button]:max-w-full [&_button]:shrink">
          {switcher ? <ProductSwitcher variant="bar" {...switcher} planLabel={planLabel} /> : <span className="truncate px-3 text-[13px] font-medium">{dealerName}</span>}
        </div>
      </div>
      <div className="shrink-0 px-4 pt-3 group-data-[collapsible=icon]:px-2 max-md:hidden">
        <PageSearch industry={industry} online={online} variant="sidebar" />
      </div>
      <SidebarContent className={cn(MENU_STYLE, "thin-scroll group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto md:pt-3")}>
        <div className="px-3.5 pt-0.5 pb-1 group-data-[collapsible=icon]:px-2">
          <Link
            href={nav.addItem.href}
            title={nav.addItem.label}
            className="group/add relative flex h-8 items-center justify-center gap-2 overflow-hidden rounded-4xl bg-[linear-gradient(135deg,color-mix(in_oklab,var(--primary),white_28%),color-mix(in_oklab,var(--primary),black_28%))] text-sm font-semibold text-primary-foreground shadow-md shadow-primary/30 transition-all group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:px-0 hover:shadow-lg hover:shadow-primary/40 active:scale-[0.98]"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/25 to-transparent"
            />
            <HugeiconsIcon
              icon={AddCircleIcon}
              strokeWidth={2}
              className="relative size-4 shrink-0 transition-transform group-hover/add:rotate-90"
            />
            <span className="relative truncate group-data-[collapsible=icon]:hidden">
              {nav.addItem.label}
            </span>
          </Link>
        </div>
        <NavMain menu={nav.menu} />
        {nav.showRecentCars ? <NavProjects cars={recentCars} /> : null}
      </SidebarContent>
      <SidebarFooter className="md:hidden">
        <NavUser user={user} />
      </SidebarFooter>
      {/* The bottom row: the collapse button on the left, as on the Cloudflare dashboard, with the product's wordmark (TanyEats, TanyRetail...) right beside it. */}
      <div className="flex shrink-0 items-center gap-2 border-t border-sidebar-border px-3.5 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2 max-md:hidden">
        <MenuToggle />
        <span className="flex items-center group-data-[collapsible=icon]:hidden">
          {industry ? <ProductLogo product={industry} className="h-5" /> : <Logo className="h-5" />}
        </span>
      </div>
    </Sidebar>
  )
}

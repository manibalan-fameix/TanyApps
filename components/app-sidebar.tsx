"use client"

import Link from "next/link"
import * as React from "react"
import { AddCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ADMIN_NAV } from "@/components/admin/nav-config"
import { QuickActions } from "@/components/admin/quick-actions"
import { SidebarTopRow } from "@/components/admin/sidebar-top-row"
import { DEFAULT_INDUSTRY, type IndustryKey } from "@/lib/verticals"
import { NavMain } from "@/components/nav-main"
import { NavProjects, type RecentCar } from "@/components/nav-projects"
import { NavSecondary } from "@/components/nav-secondary"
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
import { ProductSwitcher } from "@/components/product-switcher"
import type { BusinessSummary } from "@/lib/auth/active-business"
import { cn } from "@/lib/utils"

/**
 * Spacing and type of the left menu: 14px regular text in 30px rows with soft 16px icons, quiet 12px section headings, and
 * sub-pages lined up under their parent's label. The open page is semibold in the brand colour. Set here, on the admin's menu only,
 * so the shared sidebar component stays as shadcn ships it.
 */
export const MENU_STYLE = cn(
  // sections sit well apart; rows within one sit close together
  "gap-5 [&_[data-sidebar=menu]]:gap-1",
  "[&_[data-sidebar=group-label]]:text-xs [&_[data-sidebar=group-label]]:font-medium [&_[data-sidebar=group-label]]:tracking-normal [&_[data-sidebar=group-label]]:text-sidebar-foreground/70",
  // rows (the collapsed icon-only sidebar keeps its own square size)
  "[&_[data-sidebar=menu-button]]:h-[30px] [&_[data-sidebar=menu-button]]:gap-3 [&_[data-sidebar=menu-button]]:text-sm [&_[data-sidebar=menu-button]]:font-medium",
  "[&_[data-sidebar=menu-button]_svg]:text-sidebar-foreground/70 [&_[data-sidebar=menu-button][data-active]]:font-medium [&_[data-sidebar=menu-button][data-active]_svg]:text-primary",
  // sub-pages: no guide line, text starting where the parent's label does (10px padding + 16px icon + 12px gap)
  "[&_[data-sidebar=menu-sub]]:mx-0 [&_[data-sidebar=menu-sub]]:translate-x-0 [&_[data-sidebar=menu-sub]]:gap-1 [&_[data-sidebar=menu-sub]]:border-l-0 [&_[data-sidebar=menu-sub]]:px-0",
  "[&_[data-sidebar=menu-sub-button]]:translate-x-0 [&_[data-sidebar=menu-sub-button]]:pl-[38px] [&_[data-sidebar=menu-sub-button]]:text-sm [&_[data-sidebar=menu-sub-button]]:font-medium"
)

// shadcn "sidebar-08" block, populated with the signed-in dealer's data.
export function AppSidebar({
  dealerName,
  dealerLogoUrl,
  planLabel,
  publicUrl,
  user,
  recentCars,
  industry,
  switcher,
  ...props
}: {
  dealerName: string
  dealerLogoUrl: string | null
  planLabel: string
  publicUrl: string
  user: { name: string; email: string }
  recentCars: RecentCar[]
  industry?: IndustryKey
  /** The user's businesses and the products they could add. Absent for sessions that cannot switch (dev demo). */
  switcher?: { active: BusinessSummary; businesses: BusinessSummary[]; addable: IndustryKey[] }
} & React.ComponentProps<typeof Sidebar>) {
  const nav = ADMIN_NAV[industry ?? DEFAULT_INDUSTRY]
  return (
    <Sidebar variant="sidebar" collapsible="icon" {...props}>
      {/* On desktop the business switcher and the account menu sit in the top bar (Wix layout); phones keep them here. */}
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
      <SidebarTopRow>
        <QuickActions industry={industry ?? DEFAULT_INDUSTRY} />
      </SidebarTopRow>
      <SidebarContent className={cn(MENU_STYLE, "thin-scroll group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto md:pt-3")}>
        <div className="px-2 pt-0.5 pb-1">
          <Link
            href={nav.addItem.href}
            title={nav.addItem.label}
            className="group/add relative flex h-8 items-center justify-center gap-2 overflow-hidden rounded-lg bg-[linear-gradient(135deg,color-mix(in_oklab,var(--primary),white_28%),color-mix(in_oklab,var(--primary),black_28%))] text-sm font-semibold text-primary-foreground shadow-md shadow-primary/30 transition-all group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:px-0 hover:shadow-lg hover:shadow-primary/40 active:scale-[0.98]"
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
        {nav.groups ? (
          nav.groups.map((g) => <NavMain key={g.label} label={g.label} items={g.items} />)
        ) : (
          <NavMain items={nav.items} />
        )}
        {nav.showRecentCars ? <NavProjects cars={recentCars} /> : null}
        <NavSecondary publicUrl={publicUrl} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter className="md:hidden">
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}

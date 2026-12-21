"use client"

import Link from "next/link"
import * as React from "react"

import { superMenu } from "@/components/super/nav-config"
import { MENU_STYLE } from "@/components/app-sidebar"
import { SidebarTopRow } from "@/components/admin/sidebar-top-row"
import { NavMain } from "@/components/nav-main"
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
import { copy } from "@/lib/copy"
import { DealerMark } from "@/components/dealer-mark"
import { cn } from "@/lib/utils"

/** The dealer sidebar's shell and groups, pointed at the Tany team's pages. */
export function SuperSidebar({
  user,
  ...props
}: { user: { name: string; email: string } } & React.ComponentProps<
  typeof Sidebar
>) {
  return (
    <Sidebar variant="sidebar" collapsible="icon" {...props}>
      {/* On desktop the logo and the account menu sit in the top bar, as in the store backend. */}
      <SidebarHeader className="md:hidden">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/super" />}>
              <DealerMark name={copy.brand.name} logoUrl={null} />
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{copy.brand.name}</span>
                <span className="truncate text-xs">Super admin</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarTopRow />
      <SidebarContent className={cn(MENU_STYLE, "thin-scroll group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto md:pt-3")}>
        <NavMain menu={superMenu} />
      </SidebarContent>
      <SidebarFooter className="md:hidden">
        <NavUser user={user} minimal />
      </SidebarFooter>
    </Sidebar>
  )
}

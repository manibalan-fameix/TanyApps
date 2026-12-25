"use client"

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** The button that collapses the left menu to its icon strip and opens it again, at the bottom of the menu. */
export function MenuToggle() {
  const { state } = useSidebar()
  return (
    <Tooltip>
      <TooltipTrigger render={<SidebarTrigger className="rounded-4xl" />} />
      <TooltipContent side="right">{state === "collapsed" ? "Expand menu" : "Collapse menu"}</TooltipContent>
    </Tooltip>
  )
}

/** Super admin's row at the top of the left menu: the collapse button, on the right. Collapsed, it sits in the icon strip. */
export function SidebarTopRow({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center border-b border-sidebar-border px-2 py-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1 max-md:hidden">
      {children}
      <div className="ml-auto group-data-[collapsible=icon]:ml-0">
        <MenuToggle />
      </div>
    </div>
  )
}

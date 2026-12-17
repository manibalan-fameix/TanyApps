"use client"

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** The row at the top of the left menu: Quick Actions (if any) and the collapse button. Collapsed, the two stack in the icon strip. */
export function SidebarTopRow({ children }: { children?: React.ReactNode }) {
  const { state } = useSidebar()
  return (
    <div className="flex shrink-0 items-center border-b border-sidebar-border px-2 py-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1 max-md:hidden">
      {children}
      <Tooltip>
        <TooltipTrigger render={<SidebarTrigger className="ml-auto rounded-md group-data-[collapsible=icon]:ml-0" />} />
        <TooltipContent side="right">{state === "collapsed" ? "Expand menu" : "Collapse menu"}</TooltipContent>
      </Tooltip>
    </div>
  )
}

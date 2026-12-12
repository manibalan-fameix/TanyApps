"use client"

import * as React from "react"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { SidebarGroup, SidebarGroupLabel, useSidebar } from "@/components/ui/sidebar"

/** A heading in the left menu that folds its pages away. In the collapsed icon strip headings are hidden, so every page stays visible. */
export function NavSection({ label, children }: { label: string; children: React.ReactNode }) {
  const { state, isMobile } = useSidebar()
  const [open, setOpen] = React.useState(true)
  const strip = state === "collapsed" && !isMobile
  return (
    <Collapsible open={strip || open} onOpenChange={setOpen} render={<SidebarGroup />}>
      <SidebarGroupLabel
        render={<CollapsibleTrigger disabled={strip} />}
        className="w-full cursor-pointer hover:text-sidebar-foreground aria-expanded:[&>svg]:rotate-0 [&>svg]:ml-auto [&>svg]:size-3.5 [&>svg]:-rotate-90 [&>svg]:transition-transform"
      >
        {label}
        <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
      </SidebarGroupLabel>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  )
}

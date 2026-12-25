"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Fragment, useState } from "react"

import { currentMenuUrl, inEntry, type MenuBlock, type MenuEntry } from "@/components/admin/nav-menu"
import { ReturnsWaitingBadge } from "@/components/restaurant/order-alerts"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

/**
 * The left menu of every backend, laid out like the Wix dashboard: a short list of rows between thin lines. A row with an arrow opens
 * to show its pages, one row at a time, and the row you are in starts open. Resting the pointer on a closed row shows the same pages
 * beside the menu.
 */
export function NavMain({ menu }: { menu: MenuBlock[] }) {
  const pathname = usePathname()
  const { state, isMobile, setOpen } = useSidebar()
  const strip = state === "collapsed" && !isMobile

  const current = currentMenuUrl(menu, pathname)
  const home = menu.flat().find((e) => e.pages && inEntry(e, current))?.title ?? null
  // What you opened or closed yourself. It holds until you move to another section, which then opens instead.
  const [chosen, setChosen] = useState<{ home: string | null; open: string | null } | null>(null)
  const open = chosen && chosen.home === home ? chosen.open : home
  // The row whose pages are showing in a pop-up beside the menu.
  const [flyout, setFlyout] = useState<string | null>(null)

  const toggle = (entry: MenuEntry, next: boolean) => {
    setFlyout(null)
    // The icon strip has no room for pages: a click opens the menu at this row.
    if (strip) setOpen(true)
    setChosen({ home, open: strip || next ? entry.title : null })
  }

  return (
    <SidebarGroup className="gap-3 group-data-[collapsible=icon]:gap-2">
      {menu.map((block, i) => (
        <Fragment key={block[0].title}>
          {i > 0 ? <SidebarSeparator className="data-horizontal:w-auto" /> : null}
          <SidebarMenu>
            {block.map((entry) =>
              entry.pages ? (
                <Collapsible
                  key={entry.title}
                  open={!strip && open === entry.title}
                  onOpenChange={(next) => toggle(entry, next)}
                  render={<SidebarMenuItem />}
                >
                  <HoverCard
                    open={flyout === entry.title && !isMobile && (strip || open !== entry.title)}
                    onOpenChange={(next) => setFlyout(next ? entry.title : null)}
                  >
                    <HoverCardTrigger
                      delay={150}
                      closeDelay={150}
                      render={
                        <CollapsibleTrigger
                          render={
                            <SidebarMenuButton
                              aria-label={entry.title}
                              // Open, the page inside is marked instead.
                              isActive={entry.title === home && (strip || open !== entry.title)}
                              className="aria-expanded:[&>svg:last-child]:rotate-90"
                            />
                          }
                        />
                      }
                    >
                      <HugeiconsIcon icon={entry.icon} strokeWidth={2} />
                      <span className="truncate">{entry.title}</span>
                      {entry.badge && open !== entry.title ? <ReturnsWaitingBadge /> : null}
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        className="ml-auto transition-transform group-data-[collapsible=icon]:hidden [[aria-label$=waiting]+&]:ml-0"
                      />
                    </HoverCardTrigger>
                    <HoverCardContent side="right" align="start" sideOffset={8} alignOffset={-8} className="w-56 rounded-xl p-2">
                      {strip ? <p className="px-3 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">{entry.title}</p> : null}
                      <ul className="flex flex-col gap-px">
                        {entry.pages.map((page) => (
                          <li key={page.url}>
                            <Link
                              href={page.url}
                              onClick={() => setFlyout(null)}
                              aria-current={current === page.url ? "page" : undefined}
                              className="flex h-[34px] items-center rounded-4xl px-3 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-primary"
                            >
                              <span className="truncate">{page.title}</span>
                              {entry.badge?.url === page.url ? <ReturnsWaitingBadge /> : null}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </HoverCardContent>
                  </HoverCard>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {entry.pages.map((page) => (
                        <SidebarMenuSubItem key={page.url}>
                          <SidebarMenuSubButton isActive={current === page.url} render={<Link href={page.url} />}>
                            <span>{page.title}</span>
                            {entry.badge?.url === page.url ? <ReturnsWaitingBadge /> : null}
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </Collapsible>
              ) : (
                <SidebarMenuItem key={entry.title}>
                  <SidebarMenuButton tooltip={entry.title} isActive={inEntry(entry, current)} render={<Link href={entry.url!} />}>
                    <HugeiconsIcon icon={entry.icon} strokeWidth={2} />
                    <span>{entry.title}</span>
                    {entry.badge ? <ReturnsWaitingBadge /> : null}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            )}
          </SidebarMenu>
        </Fragment>
      ))}
    </SidebarGroup>
  )
}

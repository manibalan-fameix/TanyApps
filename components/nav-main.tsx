"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"

import type { NavMainItem } from "@/components/admin/nav-config"
import { NavSection } from "@/components/nav-section"
import { ReturnsWaitingBadge } from "@/components/restaurant/order-alerts"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { copy } from "@/lib/copy"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const within = (url: string) =>
    pathname === url || pathname.startsWith(`${url}/`)
  // A group is open while you are inside it, unless you have toggled it yourself.
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  const { state, isMobile, setOpen } = useSidebar()
  const strip = state === "collapsed" && !isMobile
  // The group whose pages are showing in a pop-up beside the menu.
  const [flyout, setFlyout] = useState<string | null>(null)

  return (
    <NavSection label={label ?? copy.admin.nav.platform}>
      <SidebarMenu>
        {items.map((item) => (
          <Collapsible
            key={item.title}
            open={toggled[item.title] ?? within(item.url)}
            onOpenChange={(open) => {
              setFlyout(null)
              // In the icon strip there is no room for sub-pages: a click opens the menu at this group.
              if (strip) {
                setOpen(true)
                setToggled((t) => ({ ...t, [item.title]: true }))
                return
              }
              // Clicking a group from outside it lands on its first page.
              const first = item.items?.[0]
              if (first && !within(item.url)) {
                router.push(first.url)
                open = true
              }
              setToggled((t) => ({ ...t, [item.title]: open }))
            }}
            render={<SidebarMenuItem />}
          >
            {item.items?.length ? (
              <>
                <HoverCard
                  open={flyout === item.title && !isMobile && (strip || !(toggled[item.title] ?? within(item.url)))}
                  onOpenChange={(open) => setFlyout(open ? item.title : null)}
                >
                  <HoverCardTrigger
                    delay={150}
                    closeDelay={150}
                    render={
                      <CollapsibleTrigger
                        render={
                          <SidebarMenuButton
                            aria-label={item.title}
                            className="aria-expanded:[&>svg:last-child]:rotate-90"
                          />
                        }
                      />
                    }
                  >
                    <HugeiconsIcon icon={item.icon} strokeWidth={2} />
                    <span>{item.title}</span>
                    <HugeiconsIcon
                      icon={ArrowRight01Icon}
                      strokeWidth={2}
                      className="ml-auto transition-transform group-data-[collapsible=icon]:hidden"
                    />
                  </HoverCardTrigger>
                  <HoverCardContent side="right" align="start" sideOffset={8} alignOffset={-8} className="w-56 rounded-xl p-2">
                    {strip ? <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">{item.title}</p> : null}
                    <ul className="flex flex-col gap-0.5">
                      {item.items.map((subItem) => (
                        <li key={subItem.url}>
                          <Link
                            href={subItem.url}
                            onClick={() => setFlyout(null)}
                            aria-current={pathname === subItem.url ? "page" : undefined}
                            className="flex h-8 items-center rounded-md px-2 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-primary"
                          >
                            <span className="truncate">{subItem.title}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </HoverCardContent>
                </HoverCard>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    {item.items.map((subItem) => (
                      <SidebarMenuSubItem key={subItem.url}>
                        <SidebarMenuSubButton
                          isActive={pathname === subItem.url}
                          render={<Link href={subItem.url} />}
                        >
                          <span>{subItem.title}</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </>
            ) : (
              <SidebarMenuButton
                tooltip={item.title}
                isActive={pathname === item.url}
                render={<Link href={item.url} />}
              >
                <HugeiconsIcon icon={item.icon} strokeWidth={2} />
                <span>{item.title}</span>
                {item.badge === "returns" ? <ReturnsWaitingBadge /> : null}
              </SidebarMenuButton>
            )}
          </Collapsible>
        ))}
      </SidebarMenu>
    </NavSection>
  )
}

"use client"

import { Add01Icon, Home01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { usePathname } from "next/navigation"

import { adminNav } from "@/components/admin/nav-config"
import { MORE, isTaskScreen } from "@/components/app/screens"
import { MobileTab, MobileTabBar } from "@/components/mobile/tab-bar"
import { useUnseenOrders } from "@/components/restaurant/order-alerts"
import { copy } from "@/lib/copy"
import { DEFAULT_INDUSTRY, type IndustryKey } from "@/lib/verticals"

/** The phone app's tabs. A form, a settings page or a single record has the screen to itself, with the back arrow to leave it. */
export function AdminMobileNav({ industry, online = false }: { industry?: IndustryKey; online?: boolean }) {
  const nav = adminNav(industry ?? DEFAULT_INDUSTRY, online)
  const pathname = usePathname()
  const unseen = useUnseenOrders()
  if (isTaskScreen(pathname, nav)) return null

  const home = pathname === "/dashboard"
  const catalogue = nav.catalogueTab.isActive(pathname)
  const inbox = nav.inboxTab.isActive(pathname)
  return (
    <MobileTabBar label="Main">
      <MobileTab href="/dashboard" icon={Home01Icon} label="Home" active={home} />
      <MobileTab href={nav.inboxTab.href} icon={nav.inboxTab.icon} label={nav.inboxTab.label} active={inbox} count={unseen} />
      <MobileTab href={nav.addItem.href} icon={Add01Icon} label={nav.addItem.label} prominent />
      <MobileTab href={nav.catalogueTab.href} icon={nav.catalogueTab.icon} label={nav.catalogueTab.label} active={catalogue} />
      <MobileTab href={MORE} icon={MoreHorizontalIcon} label={copy.admin.nav.more} active={!home && !catalogue && !inbox} />
    </MobileTabBar>
  )
}

"use client"

import { InboxIcon } from "@hugeicons/core-free-icons"
import { usePathname } from "next/navigation"

import { navCabs, navExperts, navMain, navRestaurant, navRetail } from "@/components/admin/nav-config"
import { IconTile } from "@/components/admin/side-panel"

const NAV = [...navRetail, ...navRestaurant, ...navExperts, ...navCabs, ...navMain]

/** The icon the current screen has in the menu. */
export function EmptyStateIcon() {
  const pathname = usePathname()
  return <IconTile icon={NAV.find((i) => i.url === pathname)?.icon ?? InboxIcon} className="size-12" />
}

"use client"

import { InboxIcon } from "@hugeicons/core-free-icons"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { navCabs, navExperts, navMain, navRestaurant, navRetail } from "@/components/admin/nav-config"
import { IconTile } from "@/components/admin/side-panel"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"

/** "Settings / Business details" above the title of a settings page. Nothing anywhere else. */
export function SettingsCrumbs({ title }: { title: string }) {
  const pathname = usePathname()
  if (!pathname.startsWith("/settings/") && pathname !== "/cabs/settings") return null
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink render={<Link href="/settings" />}>Settings</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage>{title}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}

const NAV = [...navRetail, ...navRestaurant, ...navExperts, ...navCabs, ...navMain]

/** The icon the current screen has in the menu. */
export function EmptyStateIcon() {
  const pathname = usePathname()
  return <IconTile icon={NAV.find((i) => i.url === pathname)?.icon ?? InboxIcon} className="size-12" />
}

"use client"

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"

import { adminNav, pageTitleFor } from "@/components/admin/nav-config"
import { PageInfo } from "@/components/admin/page-info"
import { startProgress } from "@/components/app/nav-progress"
import { useScreenTitle } from "@/components/app/screen-title"
import { MORE, parentScreen, tabRoots, visit } from "@/components/app/screens"
import { DealerMark } from "@/components/dealer-mark"
import { ProductSwitcher } from "@/components/product-switcher"
import { Button } from "@/components/ui/button"
import type { BusinessSummary } from "@/lib/auth/active-business"
import { copy } from "@/lib/copy"
import { DEFAULT_INDUSTRY, type IndustryKey } from "@/lib/verticals"

// Lives as long as the tab does, so the back arrow knows whether there is a screen of ours to go back to.
let visited: string[] = []

/** The left of the phone's top bar: the shop and its switcher on the home tab, a plain title on the other tabs, a back arrow anywhere deeper. */
export function AppBarTitle({
  industry,
  online,
  dealerName,
  switcher,
}: {
  industry?: IndustryKey
  online: boolean
  dealerName: string
  switcher?: { active: BusinessSummary; businesses: BusinessSummary[]; addable: IndustryKey[]; canAddBranch?: boolean; planLabel: string }
}) {
  const pathname = usePathname()
  const router = useRouter()
  const nav = adminNav(industry ?? DEFAULT_INDUSTRY, online)
  const own = useScreenTitle(pathname)
  const tab = [nav.catalogueTab, nav.inboxTab].find((t) => t.href === pathname)
  const title = own?.title ?? (pathname === MORE ? copy.admin.nav.more : (tab?.label ?? (pathname === nav.addItem.href ? nav.addItem.label : pageTitleFor(pathname))))

  const info = own?.info ? <PageInfo title={title} text={own.info} /> : null

  useEffect(() => {
    visited = visit(visited, pathname)
  }, [pathname])

  if (pathname === "/dashboard") {
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        <DealerMark name={dealerName} logoUrl={switcher?.active.logoUrl ?? null} className="size-9" />
        {switcher ? <ProductSwitcher variant="app" {...switcher} /> : <span className="truncate text-base font-semibold">{dealerName}</span>}
        {info}
      </div>
    )
  }

  if (tabRoots(nav).includes(pathname)) {
    return (
      <div className="flex min-w-0 items-center">
        <p className="type-section min-w-0 truncate text-xl">{title}</p>
        {info}
      </div>
    )
  }

  const back = () => {
    startProgress()
    if (visited.length > 1) router.back()
    else router.replace(parentScreen(pathname, nav))
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Button variant="ghost" size="icon" aria-label="Back" className="-ml-2.5" onClick={back}>
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-6" />
      </Button>
      <p className="type-section min-w-0 truncate">{title}</p>
      {info}
    </div>
  )
}

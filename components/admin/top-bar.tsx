"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { CrownIcon, Notification01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { AdminBreadcrumb } from "@/components/admin/admin-breadcrumb"
import { ADMIN_NAV, navSecondary, userMenuPages } from "@/components/admin/nav-config"
import { Logo, ProductLogo } from "@/components/logo"
import { NavUser } from "@/components/nav-user"
import { ProductSwitcher } from "@/components/product-switcher"
import { OrderAlertsBell } from "@/components/restaurant/order-alerts"
import { ThemeToggle } from "@/components/theme-toggle"
import { buttonVariants } from "@/components/ui/button"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Kbd } from "@/components/ui/kbd"
import type { BusinessSummary } from "@/lib/auth/active-business"
import type { IndustryKey } from "@/lib/industries"
import { DEFAULT_INDUSTRY } from "@/lib/verticals"
import { cn } from "@/lib/utils"

/** Plain text links in the bar: 14px medium, 6px corners, grey on hover (Wix's "Explore", "Help"). */
const barLink = cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 rounded-md px-3 text-sm font-medium")

/**
 * The store backend's top bar, laid out like the Wix dashboard bar: product logo, the business switcher pill,
 * text links and Upgrade on the left; search, alerts, theme and the account picture on the right.
 * On phones it stays the compact bar with the page name, since the switcher and account menu live in the sidebar there.
 */
export function AdminTopBar({
  industry,
  dealerName,
  publicUrl,
  user,
  switcher,
  showUpgrade,
  orderAlerts,
  newLeads = null,
}: {
  industry?: IndustryKey
  dealerName: string
  publicUrl: string
  user: { name: string; email: string }
  switcher?: { active: BusinessSummary; businesses: BusinessSummary[]; addable: IndustryKey[]; planLabel: string }
  showUpgrade: boolean
  orderAlerts: boolean
  /** Showrooms: enquiries still marked new. Null hides the bell. */
  newLeads?: number | null
}) {
  return (
    <div className="flex h-(--header-height) w-full items-center gap-1 px-4 md:pr-4 md:pl-2">
      {/* Phones: page name only. */}
      <div className="md:hidden">
        <AdminBreadcrumb dealerName={dealerName} />
      </div>

      {/* Desktop: Wix layout. The menu's own collapse button is at the top of the sidebar. */}
      <div className="hidden min-w-0 items-center gap-1 md:flex">
        <Link href="/dashboard" aria-label="Dashboard" className="mr-3 ml-2 flex shrink-0 items-center">
          {industry ? <ProductLogo product={industry} className="h-6" /> : <Logo className="h-6" />}
        </Link>
        {switcher ? <ProductSwitcher variant="bar" {...switcher} /> : <span className="truncate px-3 text-sm font-medium">{dealerName}</span>}
        <a href={publicUrl} target="_blank" rel="noreferrer" className={cn(barLink, "ml-2")}>
          {navSecondary.viewPage.title}
        </a>
        <Link href={navSecondary.help.url} className={barLink}>
          {navSecondary.help.title}
        </Link>
        {showUpgrade ? (
          <Link href="/settings/plan" className={cn(buttonVariants({ size: "sm" }), "ml-1 h-8 gap-1.5 rounded-md px-3 text-xs font-semibold")}>
            <HugeiconsIcon icon={CrownIcon} strokeWidth={2} className="size-4" />
            Upgrade
          </Link>
        ) : null}
      </div>

      <div className="ml-auto flex items-center gap-1">
        <div className="mr-3 hidden md:block">
          <PageSearch industry={industry} />
        </div>
        {orderAlerts ? <OrderAlertsBell /> : null}
        {newLeads !== null ? <LeadsBell count={newLeads} /> : null}
        <ThemeToggle />
        <div className="ml-2 hidden items-center md:flex">
          <NavUser variant="avatar" user={user} />
        </div>
      </div>
    </div>
  )
}

/** The showroom's bell: the retail order bell's look, pointing at the leads that are still new. */
function LeadsBell({ count }: { count: number }) {
  return (
    <Link
      href="/leads"
      aria-label={count ? `Leads (${count} new)` : "Leads"}
      className="relative inline-flex size-9 items-center justify-center rounded-full hover:bg-muted"
    >
      <HugeiconsIcon icon={Notification01Icon} strokeWidth={2} className="size-5" />
      {count > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  )
}

const noSubscribe = () => () => {}

/** Wix's search box: a wide grey field with the ⌘K hint. It jumps to any screen in this business's menu. */
function PageSearch({ industry }: { industry?: IndustryKey }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  // ⌘K on Apple devices, Ctrl K elsewhere. The server render assumes a Mac.
  const mac = React.useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => true)

  const pages = React.useMemo(() => {
    const nav = ADMIN_NAV[industry ?? DEFAULT_INDUSTRY]
    const items = nav.groups ? nav.groups.flatMap((g) => g.items) : nav.items
    const seen = new Set<string>()
    return [...items.flatMap((i) => (i.items?.length ? i.items : [{ title: i.title, url: i.url }])), navSecondary.help, ...userMenuPages]
      .filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)))
      .map((p) => ({ title: p.title, url: p.url }))
  }, [industry])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 w-[min(28rem,32vw)] items-center gap-2 rounded-md bg-muted px-3 text-xs text-muted-foreground transition-colors outline-none hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_4%)] focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-4" />
        <span className="flex-1 text-left">Search</span>
        <Kbd className="h-5 bg-transparent">{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Jump to a page">
        <Command>
          <CommandInput placeholder="Search pages..." />
          <CommandList>
            <CommandEmpty>No page matches.</CommandEmpty>
            <CommandGroup heading="Pages">
              {pages.map((p) => (
                <CommandItem
                  key={p.url}
                  value={`${p.title} ${p.url}`}
                  onSelect={() => {
                    setOpen(false)
                    router.push(p.url)
                  }}
                >
                  {p.title}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}

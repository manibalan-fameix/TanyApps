"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import * as React from "react"
import { CrownIcon, Notification01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { adminNav, navSecondary, pageTitleFor, userMenuPages } from "@/components/admin/nav-config"
import { QuickActions } from "@/components/admin/quick-actions"
import { BusinessAssistant } from "@/components/assistant/business-assistant"
import { AppBarTitle } from "@/components/app/app-bar"
import { useScreenTitle } from "@/components/app/screen-title"
import { MORE, parentScreen } from "@/components/app/screens"
import { startProgress } from "@/components/app/nav-progress"
import { NavUser } from "@/components/nav-user"
import { OrderAlertsBell } from "@/components/restaurant/order-alerts"
import { ThemeToggle } from "@/components/theme-toggle"
import { buttonVariants } from "@/components/ui/button"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Kbd } from "@/components/ui/kbd"
import type { BusinessSummary } from "@/lib/auth/active-business"
import type { IndustryKey } from "@/lib/industries"
import { DEFAULT_INDUSTRY } from "@/lib/verticals"
import { cn } from "@/lib/utils"

/** Text buttons in the bar, as on the Cloudflare dashboard: 32px high, 13px medium label beside a 17px icon. */
const barLink = cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5 px-3 text-[13px] font-medium [&_svg]:size-[17px]")

/**
 * The store backend's top bar, laid out like the Cloudflare dashboard: it spans the page only (the logo, business switcher and
 * search sit at the top of the full-height sidebar), 58px high with 16px padding. The open page's name is on the left; Quick
 * Actions, View my page, Upgrade, Tozy, alerts, theme and the account picture are on the right, 4px apart.
 * On phones it is the app bar: the shop on the home tab, the screen's title (with a back arrow) everywhere else, then search and alerts.
 */
export function AdminTopBar({
  industry,
  online = false,
  dealerName,
  publicUrl,
  user,
  switcher,
  showUpgrade,
  orderAlerts,
  newLeads = null,
  assistant = null,
}: {
  industry?: IndustryKey
  /** A professional who works online: search lists no calendar or hours. */
  online?: boolean
  dealerName: string
  publicUrl: string
  user: { name: string; email: string; avatar?: string; named?: boolean }
  switcher?: { active: BusinessSummary; businesses: BusinessSummary[]; addable: IndustryKey[]; canAddBranch?: boolean; planLabel: string }
  showUpgrade: boolean
  orderAlerts: boolean
  /** Showrooms: enquiries still marked new. Null hides the bell. */
  newLeads?: number | null
  /** Shops that take orders: the AI assistant. `enabled` is false below Pro, where it explains the plan. Null hides it. */
  assistant?: { enabled: boolean } | null
}) {
  return (
    <div data-top-bar className="flex h-(--header-height) w-full items-center gap-1 px-4">
      <div className="min-w-0 flex-1 md:hidden">
        <AppBarTitle industry={industry} online={online} dealerName={dealerName} switcher={switcher} />
      </div>

      <div className="hidden min-w-0 flex-1 items-center md:flex">
        <BarTitle industry={industry} online={online} />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <div className="md:hidden">
          <PageSearch industry={industry} online={online} variant="icon" />
        </div>
        <div className="hidden items-center gap-1 md:flex">
          <QuickActions industry={industry ?? DEFAULT_INDUSTRY} online={online} />
          <a href={publicUrl} target="_blank" rel="noreferrer" className={barLink}>
            <HugeiconsIcon icon={navSecondary.viewPage.icon} strokeWidth={2} />
            {navSecondary.viewPage.title}
          </a>
          {showUpgrade ? (
            <Link href="/settings/plan" className={cn(buttonVariants({ size: "sm" }), "gap-1.5 text-[13px]")}>
              <HugeiconsIcon icon={CrownIcon} strokeWidth={2} className="size-4" />
              Upgrade
            </Link>
          ) : null}
        </div>
        {assistant ? <BusinessAssistant enabled={assistant.enabled} shopName={dealerName} /> : null}
        {orderAlerts ? <OrderAlertsBell /> : null}
        {newLeads !== null ? <LeadsBell count={newLeads} /> : null}
        <div className="max-md:hidden">
          <ThemeToggle bar />
        </div>
        <div className="hidden items-center md:flex">
          <NavUser variant="avatar" user={user} />
        </div>
      </div>
    </div>
  )
}

/**
 * The path to the open page, 14px medium, as Cloudflare shows it at the left of its bar ("Settings / Location and range").
 * Like Cloudflare's, it is hidden while the page's own title is in view and fades in once that title slides under the bar.
 */
function BarTitle({ industry, online }: { industry?: IndustryKey; online: boolean }) {
  const pathname = usePathname()
  const own = useScreenTitle(pathname)
  const nav = adminNav(industry ?? DEFAULT_INDUSTRY, online)
  const title = own?.title ?? (pathname === nav.addItem.href ? nav.addItem.label : pageTitleFor(pathname))
  const parent = parentScreen(pathname, nav)
  const up = parent !== MORE && parent !== pathname ? { url: parent, title: pageTitleFor(parent) } : null
  const shown = usePageTitleHidden(pathname, own?.title)
  return (
    <p
      aria-hidden={!shown}
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-sm font-medium transition-opacity duration-250 ease-in-out",
        shown ? "opacity-100" : "pointer-events-none opacity-0"
      )}
    >
      {up ? (
        <>
          <Link href={up.url} tabIndex={shown ? undefined : -1} className="shrink-0 text-muted-foreground transition-colors hover:text-foreground">
            {up.title}
          </Link>
          <span aria-hidden className="text-muted-foreground/60">/</span>
        </>
      ) : null}
      <span className="truncate">{title}</span>
    </p>
  )
}

/** True once the page's own title (the first h1 in the page column) is no longer wholly visible below the top bar, or if it has none. */
function usePageTitleHidden(pathname: string, title?: string) {
  const [hidden, setHidden] = React.useState(false)
  React.useEffect(() => {
    let observer: IntersectionObserver | null = null
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector("[data-backend-column] h1")
      if (!heading) {
        setHidden(true)
        return
      }
      const barBottom = Math.round(document.querySelector("[data-top-bar]")?.getBoundingClientRect().bottom ?? 58)
      observer = new IntersectionObserver(([entry]) => setHidden(entry.intersectionRatio < 1), {
        rootMargin: `-${barBottom}px 0px 0px 0px`,
        threshold: 1,
      })
      observer.observe(heading)
    })
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
    }
  }, [pathname, title])
  return hidden
}

/** The showroom's bell: the retail order bell's look, pointing at the leads that are still new. */
function LeadsBell({ count }: { count: number }) {
  return (
    <Link
      href="/leads"
      aria-label={count ? `Leads (${count} new)` : "Leads"}
      className="relative inline-flex size-9 items-center justify-center rounded-4xl hover:bg-muted md:size-8"
    >
      <HugeiconsIcon icon={Notification01Icon} strokeWidth={2} className="size-5 md:size-[17px]" />
      {count > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs leading-4 font-semibold text-primary-foreground">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  )
}

const noSubscribe = () => () => {}

/** Page search: the full-width box under the business switcher in the sidebar (Cloudflare's "Quick search", ⌘K), or a search icon in the phone's app bar. It jumps to any screen in this business's menu. */
export function PageSearch({ industry, online, variant }: { industry?: IndustryKey; online: boolean; variant: "sidebar" | "icon" }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  // ⌘K on Apple devices, Ctrl K elsewhere. The server render assumes a Mac.
  const mac = React.useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => true)

  const pages = React.useMemo(() => {
    const nav = adminNav(industry ?? DEFAULT_INDUSTRY, online)
    const items = nav.groups.flatMap((g) => g.items)
    const seen = new Set<string>()
    return [...items.flatMap((i) => (i.items?.length ? i.items : [{ title: i.title, url: i.url }])), ...userMenuPages]
      .filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)))
      .map((p) => ({ title: p.title, url: p.url }))
  }, [industry, online])

  React.useEffect(() => {
    // Only the desktop box listens, so ⌘K never opens two dialogs.
    if (variant !== "sidebar") return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [variant])

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search"
          className="flex size-9 items-center justify-center rounded-4xl outline-none active:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search"
          title="Search"
          className="flex h-8 w-full items-center gap-2 rounded-4xl border border-sidebar-border bg-card px-3 text-[13px] text-muted-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-4 shrink-0" />
          <span className="flex-1 text-left group-data-[collapsible=icon]:hidden">Quick search...</span>
          <Kbd className="h-5 bg-transparent group-data-[collapsible=icon]:hidden">{mac ? "⌘K" : "Ctrl K"}</Kbd>
        </button>
      )}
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
                    startProgress()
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

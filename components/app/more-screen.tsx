"use client"

import { CreditCardIcon, LinkSquare02Icon, Logout01Icon, Moon02Icon, SparklesIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useTheme } from "next-themes"
import { useTransition } from "react"

import { adminNav, navSecondary } from "@/components/admin/nav-config"
import { AppRow, AppRows } from "@/components/app/app-row"
import { InstallRow } from "@/components/app/install-app"
import { tabRoots } from "@/components/app/screens"
import { DealerMark } from "@/components/dealer-mark"
import { ReturnsWaitingBadge } from "@/components/restaurant/order-alerts"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { signOutHere } from "@/components/app/push-client"
import { selectBusiness } from "@/lib/auth/actions"
import type { BusinessSummary } from "@/lib/auth/active-business"
import { copy } from "@/lib/copy"
import { productForIndustry } from "@/lib/products"
import type { IndustryKey } from "@/lib/verticals"

const n = copy.admin.nav

/** The last tab of the phone app: the shop, then every screen that has no tab of its own, in the same groups as the desktop menu. */
export function MoreScreen({
  active,
  businesses,
  planLabel,
  publicUrl,
  signedInAs,
  online,
}: {
  active: BusinessSummary
  businesses: BusinessSummary[]
  planLabel: string
  publicUrl: string
  signedInAs: string
  online: boolean
}) {
  const nav = adminNav(active.industry as IndustryKey, online)
  const { resolvedTheme, setTheme } = useTheme()
  const [switching, start] = useTransition()
  const tabs = tabRoots(nav)
  const entries = nav.menu.flat()
  const iconOf = new Map(nav.groups.flatMap((g) => g.items.map((i) => [i.url, i.icon] as const)))
  const sections = entries.flatMap((e) => {
    const pages = e.pages?.filter((p) => !tabs.includes(p.url)) ?? []
    return pages.length ? [{ title: e.title, pages }] : []
  })
  const singles = entries.flatMap((e) => (e.url && !tabs.includes(e.url) ? [{ title: e.title, url: e.url, icon: e.icon }] : []))

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div className="card-surface flex items-center gap-3 p-4">
        <DealerMark name={active.name} logoUrl={active.logoUrl} className="size-12 text-lg" />
        <div className="min-w-0 flex-1">
          <p className="type-section truncate">{active.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {productForIndustry(active.industry as IndustryKey).name}
            {signedInAs ? ` · ${signedInAs}` : ""}
          </p>
        </div>
        {planLabel ? <Badge variant="secondary">{planLabel}</Badge> : null}
      </div>

      {businesses.length > 1 ? (
        <AppRows title="Switch business">
          {businesses.map((b) => (
            <button key={b.id} type="button" disabled={switching || b.id === active.id} onClick={() => start(() => void selectBusiness(b.id))} className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left active:bg-muted">
              <DealerMark name={b.name} logoUrl={b.logoUrl} />
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-base font-medium">{b.branch?.name ?? b.name}</span>
                <span className="truncate text-xs text-muted-foreground">{productForIndustry(b.industry as IndustryKey).name}</span>
              </span>
              {b.id === active.id ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-5 text-primary" /> : null}
            </button>
          ))}
        </AppRows>
      ) : null}

      <AppRows>
        <AppRow icon={LinkSquare02Icon} title={navSecondary.viewPage.title} href={publicUrl} external />
        {singles.map((p) => <AppRow key={p.url} icon={p.icon} title={p.title} href={p.url} />)}
        <InstallRow />
      </AppRows>

      {sections.map((s) => (
        <AppRows key={s.title} title={s.title}>
          {s.pages.map((p) => (
            <AppRow key={p.url} icon={iconOf.get(p.url)} title={p.title} href={p.url} badge={p.url === "/returns" ? <ReturnsWaitingBadge /> : undefined} />
          ))}
        </AppRows>
      ))}

      <AppRows title="Account">
        <AppRow icon={SparklesIcon} title={n.upgrade} href="/settings/plan" />
        <AppRow icon={CreditCardIcon} title={n.billing} href="/settings/billing" />
        <AppRow icon={Moon02Icon} title="Dark mode" end={<Switch aria-label="Dark mode" checked={resolvedTheme === "dark"} onCheckedChange={(on) => setTheme(on ? "dark" : "light")} />} />
        <AppRow icon={Logout01Icon} title={copy.auth.signOut} onClick={() => void signOutHere()} end={<span />} />
      </AppRows>
    </div>
  )
}

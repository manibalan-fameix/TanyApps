"use client"

import Link from "next/link"
import { useTransition } from "react"
import { AddCircleIcon, ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { DealerMark } from "@/components/dealer-mark"
import { selectBusiness } from "@/lib/auth/actions"
import type { BusinessSummary } from "@/lib/auth/active-business"
import { canHaveBranches, groupBusinesses } from "@/lib/dealers/branches"
import { productForIndustry } from "@/lib/products"
import type { IndustryKey } from "@/lib/verticals/keys"
import { cn } from "@/lib/utils"

/** A product's own logo, from /public/brand. */
export function ProductIcon({ industry, className }: { industry: IndustryKey; className?: string }) {
  const { key, name } = productForIndustry(industry)
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/brand/${key}-icon.svg`} alt={name} className={cn("size-8 shrink-0 rounded-lg", className)} />
  )
}

/**
 * Sidebar header: the business that is open, with a dropdown to jump to the user's other products
 * or start one they do not have yet. Switching goes through `selectBusiness`, which re-checks membership on the server.
 */
export function ProductSwitcher({
  active,
  planLabel,
  businesses,
  addable,
  canAddBranch = false,
  variant = "sidebar",
}: {
  /** "bar" is the compact grey pill in the top bar (Wix's site switcher); "app" is the shop name in the phone's app bar; "sidebar" is the full row at the top of the sidebar. */
  variant?: "sidebar" | "bar" | "app"
  active: BusinessSummary
  planLabel: string
  businesses: BusinessSummary[]
  /** Products the user has no business in yet and may start. */
  addable: IndustryKey[]
  /** The user owns the open business, so they may add a branch to it. */
  canAddBranch?: boolean
}) {
  const { isMobile } = useSidebar()
  const [pending, startTransition] = useTransition()
  const activeProduct = productForIndustry(active.industry as IndustryKey)

  const groups = groupBusinesses(businesses)
  const menu = (
    <DropdownMenuContent className="w-72 rounded-xl p-1.5" side={variant !== "sidebar" || isMobile ? "bottom" : "right"} align="start" sideOffset={6}>
      {groups.map((g, i) => (
      <DropdownMenuGroup key={g.brand ?? g.businesses[0].id}>
        {g.brand || i === 0 || groups[i - 1].brand ? (
          <DropdownMenuLabel className="truncate px-2 pt-1 pb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">{g.brand ?? "Your products"}</DropdownMenuLabel>
        ) : null}
        {g.businesses.map((b) => {
          const current = b.id === active.id
          return (
            <DropdownMenuItem
              key={b.id}
              disabled={pending}
              onClick={() => (current ? undefined : startTransition(() => void selectBusiness(b.id)))}
              className={cn("gap-3 rounded-lg p-2", current && "bg-muted")}
            >
              {current ? <DealerMark name={b.name} logoUrl={b.logoUrl} className="size-9" /> : <ProductIcon industry={b.industry as IndustryKey} className="size-9" />}
              <div className="grid flex-1 leading-tight">
                <span className="truncate text-sm font-medium">{b.branch?.name ?? b.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {productForIndustry(b.industry as IndustryKey).name}
                  {b.branch?.isMain ? " · Main branch" : ""}
                </span>
              </div>
              {current ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-4 text-primary" /> : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuGroup>
      ))}
      {canAddBranch && canHaveBranches(active.industry) ? (
        <>
          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuItem render={<Link href="/settings/branches?new=1" />} className="gap-3 rounded-lg p-2">
            <HugeiconsIcon icon={AddCircleIcon} strokeWidth={2} className="mx-2.5 size-4 text-muted-foreground" />
            <span className="text-sm font-medium">Add a branch</span>
          </DropdownMenuItem>
        </>
      ) : null}
      {addable.length ? (
        <>
          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2 pt-1 pb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Add a product</DropdownMenuLabel>
            {addable.map((industry) => (
              <DropdownMenuItem key={industry} render={<Link href={`/onboarding?industry=${industry}`} />} className="gap-3 rounded-lg p-2">
                <ProductIcon industry={industry} className="size-9" />
                <div className="grid flex-1 leading-tight">
                  <span className="truncate text-sm font-medium">{productForIndustry(industry).name}</span>
                  <span className="truncate text-xs text-muted-foreground">Set up in minutes</span>
                </div>
                <HugeiconsIcon icon={AddCircleIcon} strokeWidth={2} className="size-4 text-muted-foreground" />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </>
      ) : null}
    </DropdownMenuContent>
  )

  if (variant === "bar") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="secondary" size="sm" className="h-8 max-w-56 gap-1 rounded-4xl px-3 text-sm font-medium aria-expanded:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_8%)]" />}
        >
          <span className="truncate">{active.name}</span>
          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-4 text-muted-foreground" />
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    )
  }

  if (variant === "app") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger className="flex min-h-11 min-w-0 items-center gap-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
          <span className="grid min-w-0 leading-tight">
            <span className="truncate text-base font-semibold">{active.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {activeProduct.name}
              {planLabel ? ` · ${planLabel}` : ""}
            </span>
          </span>
          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}>
            <DealerMark name={active.name} logoUrl={active.logoUrl} className="size-7" />
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{active.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {activeProduct.name}
                {planLabel ? ` · ${planLabel}` : ""}
              </span>
            </div>
            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="ml-auto size-4 text-muted-foreground" />
          </DropdownMenuTrigger>
          {menu}
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

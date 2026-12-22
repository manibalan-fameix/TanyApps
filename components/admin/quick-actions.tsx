"use client"

import Link from "next/link"
import * as React from "react"
import { Add01Icon, ArrowDown01Icon, Cancel01Icon, GridViewIcon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { quickActions } from "@/components/admin/quick-actions-config"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import type { IndustryKey } from "@/lib/verticals"

const ALL = "All"

/**
 * The Quick Actions pop-up at the top of the left menu: everything the owner can add or set up, searchable and grouped.
 * The button shrinks to its icon when the menu is collapsed.
 */
export function QuickActions({ industry, online = false }: { industry: IndustryKey; online?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [category, setCategory] = React.useState(ALL)

  const groups = quickActions(industry, online)
  const q = query.trim().toLowerCase()
  const shown = groups
    .filter((g) => category === ALL || g.title === category)
    .map((g) => ({ ...g, actions: q ? g.actions.filter((a) => `${a.title} ${g.title}`.toLowerCase().includes(q)) : g.actions }))
    .filter((g) => g.actions.length > 0)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Starts fresh each time it opens.
        if (next) {
          setQuery("")
          setCategory(ALL)
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label="Quick Actions"
            className="min-w-0 rounded-md px-2 text-xs font-semibold group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:px-0"
          />
        }
      >
        <HugeiconsIcon icon={GridViewIcon} strokeWidth={2} />
        <span className="truncate group-data-[collapsible=icon]:hidden">Quick Actions</span>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={8}
        className="max-h-(--available-height) w-[min(23.75rem,calc(100vw-1.5rem))] gap-0 overflow-hidden rounded-xl p-0"
      >
        <div className="flex shrink-0 flex-col gap-4 border-b px-4 pt-4 pb-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <PopoverTitle className="type-section">Quick Actions</PopoverTitle>
              <PopoverDescription className="text-xs">Add anything you need for your business.</PopoverDescription>
            </div>
            <Button variant="secondary" size="icon-xs" aria-label="Close" className="rounded-full" onClick={() => setOpen(false)}>
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="quick-actions-search" className="text-muted-foreground">
                Search:
              </label>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="xs" className="px-1.5 underline underline-offset-3" />}>
                  Category ({category})
                  <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuRadioGroup value={category} onValueChange={(value) => setCategory(String(value))}>
                    {[ALL, ...groups.map((g) => g.title)].map((title) => (
                      <DropdownMenuRadioItem key={title} value={title}>
                        {title}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <InputGroup className="rounded-lg">
              <InputGroupAddon>
                <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
              </InputGroupAddon>
              <InputGroupInput id="quick-actions-search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g., I want to add a..." />
            </InputGroup>
          </div>
        </div>
        <div className="thin-scroll flex min-h-0 flex-col gap-6 overflow-y-auto px-4 py-5">
          {shown.length === 0 ? <p className="py-6 text-center text-muted-foreground">No action matches.</p> : null}
          {shown.map((group) => (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold">{group.title}</h3>
                <p className="text-xs text-muted-foreground">{group.description}</p>
              </div>
              {group.actions.map((action) => (
                <Link
                  key={action.href}
                  href={action.href}
                  onClick={() => setOpen(false)}
                  className="group/action flex h-12 shrink-0 items-center gap-3 rounded-xl border px-4 text-sm font-medium transition-colors outline-none hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  <HugeiconsIcon icon={action.icon} strokeWidth={2} className="size-4 shrink-0 text-muted-foreground group-hover/action:text-primary" />
                  <span className="min-w-0 flex-1 truncate">{action.title}</span>
                  <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-4 shrink-0 text-primary" />
                </Link>
              ))}
            </section>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

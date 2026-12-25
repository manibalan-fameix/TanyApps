"use client"

import { InformationCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/**
 * The small "i" beside a field's label or a section's title, holding its help text so the form shows only labels and
 * controls. It opens on hover or focus on a computer and on a tap on a phone (a plain tooltip never opens on touch).
 */
export function InfoTip({ label, children }: { /** What the help is about, for screen readers: "About Delivery range". */ label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger openOnHover delay={100} aria-label={`About ${label}`} className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-72 gap-1 p-3 text-sm text-muted-foreground [&_a]:text-foreground">
        {children}
      </PopoverContent>
    </Popover>
  )
}

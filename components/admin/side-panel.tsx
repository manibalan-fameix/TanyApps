"use client"

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { useState } from "react"

import { FooterSlot } from "@/components/restaurant/popup"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

/**
 * The details of one record, opened from its row: what it is at the top, sections divided by a line, and the main actions fixed at the bottom
 * (wrap them in `PopupFooter`). Docked beside the list on wide screens, over it on small ones.
 */
export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  icon,
  wide = false,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  icon?: IconSvgElement
  /** For a record with a lot on it, like an order. */
  wide?: boolean
  children: React.ReactNode
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn("gap-0 data-[side=right]:w-full", wide ? "data-[side=right]:sm:max-w-lg" : "data-[side=right]:sm:max-w-md")}>
        <SheetHeader className="shrink-0 flex-row items-center gap-3 border-b pr-14">
          {icon ? <IconTile icon={icon} /> : null}
          <div className="grid min-w-0 gap-1">
            <SheetTitle className="wrap-anywhere">{title}</SheetTitle>
            {description ? <SheetDescription className="wrap-anywhere">{description}</SheetDescription> : null}
          </div>
        </SheetHeader>
        <FooterSlot.Provider value={slot}>
          {/* Wait for the footer, so its buttons never flash inside the scrolling part. */}
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">{slot ? children : null}</div>
        </FooterSlot.Provider>
        <div ref={setSlot} className="shrink-0 empty:hidden [&:not(:empty)]:border-t [&:not(:empty)]:p-4" />
      </SheetContent>
    </Sheet>
  )
}

/** One part of a side panel. Parts are divided by a line. */
export function PanelSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-b p-6 last:border-b-0">
      {title ? <h3 className="type-subsection">{title}</h3> : null}
      {children}
    </section>
  )
}

/** The square icon at the start of a row or a panel. */
export function IconTile({ icon, className }: { icon: IconSvgElement; className?: string }) {
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary", className)}>
      <HugeiconsIcon icon={icon} strokeWidth={2} className="size-5" />
    </span>
  )
}

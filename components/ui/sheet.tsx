"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "@animate-ui/react/primitives/base-ui/dialog"
import { cn } from "cn"

import { BackCloses } from "@/components/app/back-closes"
import { Button } from "@/components/ui/button"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowLeft01Icon, Cancel01Icon } from "@hugeicons/core-free-icons"

/** Wide enough for the menu, a list and a side panel next to each other. */
const DOCK_QUERY = "(min-width: 1280px)"
const subscribeToDock = (onChange: () => void) => {
  const mql = window.matchMedia(DOCK_QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

const DockAllowed = React.createContext(false)
const Docked = React.createContext(false)

/**
 * Inside this, right-hand sheets open as a side panel on wide screens (the Wix dashboard pattern): the page narrows to make room and stays
 * usable, with nothing dimmed. On smaller screens, and everywhere outside it, a sheet covers the page as usual.
 */
function SheetDock({ enabled = true, children }: { enabled?: boolean; children: React.ReactNode }) {
  return <DockAllowed.Provider value={enabled}>{children}</DockAllowed.Provider>
}

/** `dock={false}` keeps a very wide sheet over the page, where docking would leave no room for the page. */
function Sheet({ dock = true, ...props }: SheetPrimitive.Root.Props & { dock?: boolean }) {
  const allowed = React.useContext(DockAllowed)
  const wide = React.useSyncExternalStore(subscribeToDock, () => window.matchMedia(DOCK_QUERY).matches, () => false)
  const docked = dock && allowed && wide
  return (
    <Docked.Provider value={docked}>
      {/* A docked panel closes with its button or Escape, not with a click on the page beside it. */}
      <SheetPrimitive.Root data-slot="sheet" {...(docked ? { modal: false, disablePointerDismissal: true } : null)} {...props} />
    </Docked.Provider>
  )
}

/** Makes room for the open panel: globals.css pads the page by `--side-panel-width`. */
function useReservedRoom(active: boolean) {
  return React.useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !active) return
      const root = document.documentElement
      const observer = new ResizeObserver(() => root.style.setProperty("--side-panel-width", `${node.offsetWidth}px`))
      observer.observe(node)
      return () => observer.disconnect()
    },
    [active],
  )
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-[60] bg-black/30 supports-backdrop-filter:backdrop-blur-sm",
        className
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
}) {
  const docked = React.useContext(Docked) && side === "right"
  const reserveRoom = useReservedRoom(docked)
  return (
    <SheetPortal>
      {docked ? null : <SheetOverlay />}
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        data-docked={docked || undefined}
        className={cn(
          "fixed z-[60] flex flex-col bg-popover bg-clip-padding text-sm text-popover-foreground shadow-xl data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
          docked && "data-[side=right]:sm:max-w-md",
          className
        )}
        {...props}
      >
        {/* Only the inside scrolls, so the close button stays in view. */}
        {docked ? <div ref={reserveRoom} className="thin-scroll flex min-h-0 w-full flex-1 flex-col overflow-y-auto">{children}</div> : children}
        <BackCloses />
        {showCloseButton && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-4 right-4 bg-secondary"
                size="icon-sm"
              />
            }
          >
            {/* On a phone a side sheet is a screen of its own, so it shows a back arrow instead (see "Phone app" in globals.css). */}
            <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="sheet-back hidden" />
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="sheet-x" />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-6", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-6", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-(length:--card-title-size) leading-(--card-title-leading) font-(weight:--card-title-weight) tracking-(--card-title-tracking) text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-(length:--description-size) text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetDock,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}

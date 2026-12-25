"use client"

import { useEffect, useRef, useState } from "react"
import { Location01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { useGuestLocation } from "@/components/restaurant/store/location"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

/** How long "We found you" stays before the pop-up closes and the strip under the header takes over. */
const FOUND_MS = 1800

/** The pin on a small map with a radar turning around it. Found, the radar stops and the pin becomes a tick. */
function Radar({ found }: { found: boolean }) {
  return (
    <div aria-hidden className="relative mx-auto my-2 flex size-48 items-center justify-center">
      <div className="absolute inset-0 overflow-hidden rounded-full bg-primary/10">
        <svg viewBox="0 0 192 192" className="size-full fill-none stroke-background" strokeWidth="7" strokeLinecap="round">
          <path d="M-6 62 C50 48 84 84 198 58M-6 138 C60 118 110 160 198 126M58 -6 C46 60 74 120 56 198M132 -6 C148 70 112 120 136 198" />
          <path strokeWidth="3" d="M94 -6 L98 198M-6 100 L198 92" />
        </svg>
        {found ? null : <div className="absolute inset-0 animate-spin rounded-full bg-[conic-gradient(from_0deg,transparent_0deg_250deg,color-mix(in_oklab,var(--primary)_45%,transparent)_360deg)] [animation-duration:2.2s] motion-reduce:hidden" />}
      </div>
      <span className="absolute inset-7 rounded-full border border-primary/25" />
      <span className="absolute inset-13 rounded-full border border-primary/35" />
      {found ? null : (
        <>
          <span className="absolute size-16 animate-ping rounded-full bg-primary/30 [animation-duration:2.2s] motion-reduce:animate-none" />
          <span className="absolute size-16 animate-ping rounded-full bg-primary/20 [animation-delay:1.1s] [animation-duration:2.2s] motion-reduce:animate-none" />
        </>
      )}
      <span
        key={found ? "found" : "finding"}
        className={cn("relative flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background", found && "animate-in duration-300 zoom-in-50 motion-reduce:animate-none")}
      >
        <HugeiconsIcon icon={found ? Tick02Icon : Location01Icon} strokeWidth={2} className={cn("size-8", !found && "translate-y-1 animate-bounce [animation-duration:1.4s] motion-reduce:translate-y-0 motion-reduce:animate-none")} />
      </span>
    </div>
  )
}

/**
 * The first-visit pop-up: finds the guest by itself, names the place, then closes. When the place cannot be found, or is too
 * far, the pop-up turns into the list of other ways to choose (`onGiveUp`).
 */
export function LocationFinder({ restaurant, focusRef, onGiveUp }: { restaurant: string; /** Focused when the pop-up opens, so no button looks pressed. */ focusRef: React.Ref<HTMLParagraphElement>; onGiveUp: () => void }) {
  const t = useT()
  const { location, locateOnArrival, setOpen, setPickerOpen } = useGuestLocation()
  const [found, setFound] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    void locateOnArrival().then((ok) => (ok ? setFound(true) : onGiveUp()))
    // Asked once, when the pop-up opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!found) return
    const id = window.setTimeout(() => setOpen(false), FOUND_MS)
    return () => window.clearTimeout(id)
  }, [found, setOpen])

  const place = found && location ? [location.area, location.city].filter((v, i, all) => v && all.indexOf(v) === i).join(", ") || location.pincode : ""
  return (
    <>
      <p ref={focusRef} tabIndex={-1} className="text-center outline-none text-sm font-medium text-muted-foreground">{t("Welcome to {name}", { name: restaurant })}</p>
      <Radar found={found} />
      <DialogHeader className="text-center" role="status">
        <DialogTitle className="text-xl font-bold tracking-tight">{found ? t("We found you") : t("Finding your location")}</DialogTitle>
        <DialogDescription className={cn(found && "text-base font-medium text-foreground")}>{found ? place : t("Press Allow if your browser asks.")}</DialogDescription>
      </DialogHeader>
      <Button
        variant="link"
        size="sm"
        className={cn("justify-self-center text-muted-foreground underline underline-offset-4", found && "invisible")}
        onClick={() => {
          setOpen(false)
          setPickerOpen(true)
        }}
      >
        {t("Choose another place")}
      </Button>
    </>
  )
}

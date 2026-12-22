"use client"

import { useState } from "react"
import { ArrowLeftRightIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/** Two photos of the same work on top of each other: drag, tap or use the arrow keys to uncover more of either. */
export function BeforeAfter({ before, after, className }: { before: string; after: string; className?: string }) {
  const t = useT()
  const [at, setAt] = useState(50)
  return (
    <div className={cn("relative isolate overflow-hidden rounded-lg bg-muted select-none", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt={t("After")} loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before} alt={t("Before")} loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
      <Badge variant="secondary" aria-hidden className={cn("absolute top-2.5 left-2.5 bg-background/90 transition-opacity", at < 20 && "opacity-0")}>{t("Before")}</Badge>
      <Badge variant="secondary" aria-hidden className={cn("absolute top-2.5 right-2.5 bg-background/90 transition-opacity", at > 80 && "opacity-0")}>{t("After")}</Badge>
      {/* The control itself is see-through and covers the photo. An up or down swipe still scrolls the page. */}
      <input
        type="range"
        min={0}
        max={100}
        value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-label={t("Compare before and after")}
        className="peer absolute inset-0 z-10 size-full cursor-ew-resize touch-pan-y opacity-0"
      />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-background peer-focus-visible:[&>span]:ring-[3px] peer-focus-visible:[&>span]:ring-ring" style={{ left: `${at}%` }}>
        <span className="absolute top-1/2 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-background text-foreground shadow-md">
          <HugeiconsIcon icon={ArrowLeftRightIcon} strokeWidth={2} className="size-4" />
        </span>
      </div>
    </div>
  )
}

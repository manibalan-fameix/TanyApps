"use client"

import Link from "next/link"
import { useState, useSyncExternalStore } from "react"

import { buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { type IndustryKey, getVertical } from "@/lib/verticals"
import { storeTerms } from "@/lib/verticals/terms"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const subscribe = () => () => {}
const seenKey = (dealerId: string) => `tany:welcome-seen:${dealerId}`
function readSeen(dealerId: string) {
  try {
    return localStorage.getItem(seenKey(dealerId)) !== null
  } catch {
    return false
  }
}

/** One-time greeting for a dealer who has just created their showroom. */
/** For a professional who works online (an influencer), who has no hours or calendar to set. */
const ONLINE_STEPS = [
  "Add your services, like a reel or a story, each with its price.",
  "Put your booking link in your Instagram bio and YouTube description.",
  "Brands book and send their brief. You accept or decline here.",
]

export function WelcomeDialog({
  name,
  planLabel,
  maxLiveCars,
  free,
  dealerId,
  isNew,
  industry = "motors",
  businessType,
  menuLimit,
}: {
  name: string
  planLabel: string
  maxLiveCars: number
  free: boolean
  dealerId: string
  /** The showroom was created recently. */
  isNew: boolean
  industry?: IndustryKey
  businessType?: string | null
  /** Restaurants: dishes allowed on the plan (null is unlimited). */
  menuLimit?: number | null
}) {
  const vertical = getVertical(industry)
  const terms = storeTerms(industry, businessType)
  const capText =
    vertical.planLimit === "menu_items"
      ? menuLimit == null
        ? `unlimited ${terms.items}`
        : `up to ${menuLimit.toLocaleString("en-IN")} ${terms.items}`
      : `up to ${maxLiveCars} cars live`
  // Hidden on the server and until the browser says this dealer has not seen it, so there is no flash or mismatch.
  const seen = useSyncExternalStore(
    subscribe,
    () => readSeen(dealerId),
    () => true
  )
  const [dismissed, setDismissed] = useState(false)
  const open = isNew && !seen && !dismissed
  const setOpen = (next: boolean) => {
    if (next) return
    setDismissed(true)
    try {
      localStorage.setItem(seenKey(dealerId), "1")
    } catch {
      // Without storage it may show again next visit.
    }
  }

  const steps = terms.online ? ONLINE_STEPS : vertical.welcomeSteps

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Welcome to Tany, {name}!</DialogTitle>
          <DialogDescription>
            Your {vertical.pageNoun} is live on the {planLabel} plan
            {free
              ? `, free for as long as you like with ${capText}. Upgrade any time.`
              : `, with ${capText}.`}
          </DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-2 text-sm">
          {steps.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
        <DialogFooter>
          <Link
            href={vertical.firstItemHref}
            onClick={() => setOpen(false)}
            className={cn(buttonVariants({ size: "lg" }))}
          >
            {vertical.welcomeCta}
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            Explore the dashboard
          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" /></button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

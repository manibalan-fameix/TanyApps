"use client"

import { ArrowRight01Icon, RestaurantTableIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { getTablesFree } from "@/app/(tenant)/sites/[dealer]/book-table/actions"
import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import { cn } from "@/lib/utils"

const REFRESH_MS = 60_000

/** How many tables are free right now, for guests. Asked for after the page loads, so it never slows the page. An old or unknown number is not shown. */
export function TablesFree({ link = false, className }: { /** Opens the Book table page. */ link?: boolean; className?: string }) {
  const t = useT()
  const [free, setFree] = useState<number | null>(null)
  useEffect(() => {
    let gone = false
    const check = async () => {
      if (document.visibilityState !== "visible") return
      const res = await getTablesFree().catch(() => null)
      if (!gone) setFree(res?.free ?? null)
    }
    void check()
    const timer = setInterval(() => void check(), REFRESH_MS)
    const seen = () => void check()
    document.addEventListener("visibilitychange", seen)
    return () => {
      gone = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", seen)
    }
  }, [])
  if (free === null) return null
  const box = cn("flex items-center gap-3 rounded-2xl border bg-card p-3", className)
  const body = (
    <>
      <HugeiconsIcon icon={RestaurantTableIcon} strokeWidth={1.75} aria-hidden className={cn("size-7 shrink-0", free ? "text-primary" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{free ? t.n(free, "{n} table free now", "{n} tables free now") : t("No table is free now")}</span>
        <span className="block text-sm text-muted-foreground">{t(free ? msg("Walk in, or book one for later.") : msg("Book one for later."))}</span>
      </span>
    </>
  )
  if (!link) return <div role="status" className={box}>{body}</div>
  return (
    <Link href="/book-table" className={cn(box, "transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none")}>
      {body}
      <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

"use client"

import { InstagramIcon, YoutubeIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import { compactCount } from "@/lib/restaurant/followers"
import { cn } from "@/lib/utils"

/** An influencer's own pages and how many people follow them, as they typed it. */
export type CreatorPages = { instagram: string; instagramFollowers: number | null; youtube: string; youtubeSubscribers: number | null }

const BOX = "flex min-w-0 flex-1 items-center gap-3 rounded-xl border bg-card p-3 sm:max-w-64"

/** Instagram and YouTube side by side: the count first, because that is what a brand looks for. Nothing filled in, nothing shown. */
export function CreatorLinks({ pages, className }: { pages: CreatorPages | null; className?: string }) {
  const t = useT()
  if (!pages) return null
  const shown = [
    { name: "Instagram", icon: InstagramIcon, href: pages.instagram, count: pages.instagramFollowers, people: msg("Instagram followers") },
    { name: "YouTube", icon: YoutubeIcon, href: pages.youtube, count: pages.youtubeSubscribers, people: msg("YouTube subscribers") },
  ].filter((p) => p.href || p.count)
  if (!shown.length) return null
  return (
    <ul className={cn("flex gap-3", className)}>
      {shown.map((p) => {
        const body = (
          <>
            <HugeiconsIcon icon={p.icon} strokeWidth={1.75} aria-hidden className="size-7 shrink-0 text-primary" />
            <span className="min-w-0">
              <span className="block text-lg leading-tight font-bold tracking-tight">{p.count ? compactCount(p.count) : p.name}</span>
              <span className="block text-xs leading-tight text-muted-foreground">{t(p.count ? p.people : msg("See my page"))}</span>
            </span>
          </>
        )
        return (
          <li key={p.name} className="flex min-w-0 flex-1 sm:flex-none sm:basis-64">
            {p.href ? (
              <a href={p.href} target="_blank" rel="noreferrer" className={cn(BOX, "transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none")}>{body}</a>
            ) : (
              <div className={BOX}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

"use client"

import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import type { SettingsSection } from "@/components/settings/sections"
import { cn } from "@/lib/utils"

/**
 * A settings page with its group's pages listed in a card on the left, so the owner can move between them without
 * going back to Settings. Desktop only: on a phone the app bar's back button does this.
 */
export function SettingsFrame({ sections, children }: { sections: SettingsSection[]; children: React.ReactNode }) {
  const path = usePathname()
  const at = (url: string) => path === url || path.startsWith(`${url}/`)
  const section = path === "/settings" ? null : sections.find((s) => s.links.some((l) => at(l.url)))
  if (!section) return children
  return (
    <div className="grid w-full min-w-0 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label={section.title} className="card-surface sticky top-20 hidden self-start overflow-hidden py-3 lg:block">
        <p className="px-4 pb-2 type-subsection">{section.title}</p>
        <ul className="grid">
          {section.links.map((l) => {
            const on = at(l.url)
            return (
              <li key={l.url}>
                <Link
                  href={l.url}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 px-4 py-2.5 text-sm outline-none transition-colors focus-visible:bg-muted",
                    on ? "bg-muted font-medium text-primary" : "hover:bg-muted/50",
                  )}
                >
                  <HugeiconsIcon icon={l.icon} strokeWidth={2} className={cn("size-4 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
                  {l.title}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

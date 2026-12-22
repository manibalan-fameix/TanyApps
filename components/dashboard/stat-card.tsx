"use client"

import Link from "next/link"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

import { IconTile } from "@/components/admin/side-panel"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"

export type StatCardProps = {
  icon: IconSvgElement
  label: string
  value: string
  /** Short tag beside the value, e.g. "1 draft". */
  pill?: string
  /** 0-100. Shows a slim bar under the value. */
  progress?: number
  href?: string
}

/** One number in a compact tile: icon, label and value on one line, or stacked on a phone, where two tiles share the width. The whole tile opens `href`. */
export function StatCard({
  icon,
  label,
  value,
  pill,
  progress,
  href,
}: StatCardProps) {
  return (
    <Card className="relative justify-center gap-3 p-4 transition-colors has-[a:hover]:bg-muted/40 max-md:justify-start max-md:p-3.5">
      <div className="flex items-center gap-3 max-md:flex-wrap max-md:gap-2.5">
        <IconTile icon={icon} className="max-md:size-8" />
        <div className="min-w-0 flex-1 max-md:order-3 max-md:basis-full">
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <p className="type-section max-w-full truncate">{value}</p>
            {pill ? <Badge variant="secondary">{pill}</Badge> : null}
          </div>
        </div>
        {href ? (
          <Link
            href={href}
            aria-label={`Open ${label}`}
            className="shrink-0 text-muted-foreground outline-none max-md:order-2 max-md:ml-auto after:absolute after:inset-0 after:rounded-(--card-radius) focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={2}
              className="size-4"
            />
          </Link>
        ) : null}
      </div>
      {progress != null ? (
        <Progress value={Math.min(100, progress)} />
      ) : null}
    </Card>
  )
}

import Link from "next/link"

import { cn } from "@/lib/utils"

/** Tabs whose choice lives in the address, such as 7 / 30 / 90 days. Drawn exactly like `components/ui/tabs`, which is for choices kept on the page. */
export function Segments({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} data-slot="tabs-list" className="inline-flex h-9 w-fit shrink-0 items-center rounded-full bg-muted p-1 text-muted-foreground">
      {children}
    </div>
  )
}

export function SegmentLink({ href, active, testId, children }: { href: string; active: boolean; testId?: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      data-testid={testId}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-full flex-1 items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap text-foreground/60 transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        active && "bg-background text-foreground dark:bg-input/30",
      )}
    >
      {children}
    </Link>
  )
}

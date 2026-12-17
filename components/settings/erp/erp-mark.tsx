import type { ErpProvider } from "@/lib/erp/profiles"
import { ERP_PROFILES } from "@/lib/erp/profiles"
import { cn } from "@/lib/utils"

/** The logo tile: the software's initials on a neutral tile, so the store backend stays in Tany's own colours. */
export function ErpMark({ provider, className }: { provider: ErpProvider; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted text-xs font-semibold tracking-tight text-foreground", className)}>
      {ERP_PROFILES[provider].mark}
    </span>
  )
}

export function ago(date: Date | null): string {
  if (!date) return "never"
  const s = Math.round((Date.now() - new Date(date).getTime()) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`
  return new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
}

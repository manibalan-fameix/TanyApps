import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** One choice in a set: filters above a phone list, days of the week, languages. Every pick-from-a-few control in the backend uses this chip. */
export function ToggleChip({ on, count, disabled, onClick, testId, children }: { on: boolean; count?: number; disabled?: boolean; onClick: () => void; testId?: string; children: React.ReactNode }) {
  return (
    <Button type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} disabled={disabled} data-testid={testId} className="gap-1.5 text-sm" onClick={onClick}>
      {children}
      {count !== undefined ? <span className={cn("text-xs tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{count.toLocaleString("en-IN")}</span> : null}
    </Button>
  )
}

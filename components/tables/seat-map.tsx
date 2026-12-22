"use client"

import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { type PlanTable, type TableState, byArea } from "@/lib/tables/plan"
import { cn } from "@/lib/utils"

/** Chairs drawn on each side of a table. A longer table says its size in words only. */
const MAX_CHAIRS = 8

const STATE_LABEL: Record<TableState, string> = { free: "free", taken: "taken", large: "kept for larger groups" }

export function Chairs({ count, className }: { count: number; className: string }) {
  return (
    <span aria-hidden className="flex h-2 justify-center gap-1.5">
      {Array.from({ length: Math.min(count, MAX_CHAIRS) }, (_, i) => <span key={i} className={cn("h-2 w-5 rounded-sm transition-colors", className)} />)}
    </span>
  )
}

/** The seating plan: every area with its tables, drawn with their chairs. Tap a free one to pick it, as with cinema seats. */
export function SeatMap({ tables, states, chosen, best, onTap }: { tables: PlanTable[]; states: ReadonlyMap<string, TableState>; chosen: readonly string[]; /** The tables that fit the group best, marked. */ best?: ReadonlySet<string>; onTap: (table: PlanTable) => void }) {
  return (
    <div className="grid gap-8">
      {byArea(tables).map(({ area, tables: inArea }) => (
        <section key={area} aria-label={area} className="grid gap-4">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold">{area}</h3>
            <span aria-hidden className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">{inArea.filter((t) => states.get(t.id) === "free").length} free</span>
          </div>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-5 sm:gap-x-6">
            {inArea.map((t) => {
              const state = states.get(t.id) ?? "taken"
              const on = chosen.includes(t.id)
              const fits = !on && state === "free" && best?.has(t.id)
              const chairs = on ? "bg-primary" : state !== "free" ? "bg-muted" : fits ? "bg-primary/35" : "bg-muted-foreground/35"
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={state !== "free" && !on}
                  aria-pressed={on}
                  aria-label={`Table ${t.name}, ${t.seats} ${t.seats === 1 ? "seat" : "seats"}, ${on ? "picked" : STATE_LABEL[state]}`}
                  onClick={() => onTap(t)}
                  className="grid gap-1 rounded-xl p-0.5 transition-transform focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none enabled:active:scale-95 disabled:cursor-not-allowed"
                >
                  <Chairs count={Math.ceil(t.seats / 2)} className={chairs} />
                  <span
                    className={cn(
                      "flex h-14 min-w-16 flex-col items-center justify-center rounded-lg border px-3 transition-colors",
                      on
                        ? "border-primary bg-primary text-primary-foreground ring-3 ring-primary/25"
                        : state === "free"
                          ? cn("border-foreground/60 bg-background", fits && "border-primary bg-primary/10")
                          : "border-border bg-muted/40 text-muted-foreground/60",
                    )}
                    // A table grows with its chairs, so the plan reads at a glance.
                    style={{ width: `${Math.min(Math.ceil(t.seats / 2), MAX_CHAIRS) * 1.625}rem` }}
                  >
                    {state === "taken" && !on ? (
                      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-5" />
                    ) : (
                      <>
                        <span className="text-sm leading-tight font-semibold whitespace-nowrap">{t.name}</span>
                        <span className="text-[11px] leading-tight whitespace-nowrap">{t.seats} {t.seats === 1 ? "seat" : "seats"}</span>
                      </>
                    )}
                  </span>
                  <Chairs count={Math.floor(t.seats / 2)} className={chairs} />
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

/** What the colours on the plan mean. */
export function SeatLegend({ large }: { /** Some tables are kept for larger groups. */ large: boolean }) {
  const key = (label: string, className: string, cross = false) => (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={cn("flex size-4 items-center justify-center rounded-sm border", className)}>{cross ? <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3" /> : null}</span>
      {label}
    </li>
  )
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      {key("Free", "border-foreground/60 bg-background")}
      {key("Best fit", "border-primary bg-primary/10")}
      {key("Picked", "border-primary bg-primary")}
      {key("Taken", "border-border bg-muted/40", true)}
      {large ? key("For larger groups", "border-border bg-muted/40") : null}
    </ul>
  )
}

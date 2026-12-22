"use client"

import { useState } from "react"

import { useT } from "@/components/i18n/i18n-provider"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useIsMobile } from "@/hooks/use-mobile"
import { type SizeChart, chartRows, toCm } from "@/lib/restaurant/fashion"
import { formatRupees } from "@/lib/restaurant/menu"
import { cn } from "@/lib/utils"

/**
 * The size chart of one piece, beside the page on a computer and from the bottom on a phone: garment measurements in inches or
 * centimetres, a tap on a row picks that size, and a second tab says how to measure. Sold-out sizes are shown but cannot be picked.
 */
export function SizeChartSheet({
  open, onOpenChange, chart, name, photo, price, sizes, soldOut, selected, onSelect, themeVars,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  chart: SizeChart
  name: string
  photo: string | null
  price: number
  /** The sizes this piece comes in. */
  sizes: string[]
  soldOut: string[]
  selected: string | null
  onSelect: (size: string) => void
  /** The shop's colours: a sheet is drawn outside the page that sets them. */
  themeVars?: React.CSSProperties
}) {
  const t = useT()
  const isMobile = useIsMobile()
  const [unit, setUnit] = useState<"in" | "cm">("in")
  const rows = chartRows(chart, sizes)
  const isOut = (size: string) => soldOut.some((s) => s.toLowerCase() === size.toLowerCase())

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={isMobile ? "bottom" : "right"} style={themeVars} className={cn("gap-0 overflow-y-auto p-0", isMobile ? "max-h-[88dvh] rounded-t-3xl" : "w-full sm:max-w-lg")}>
        <SheetHeader className="flex-row items-center gap-4 border-b border-border p-5">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="h-20 w-16 shrink-0 rounded-lg bg-muted object-cover" />
          ) : null}
          <div className="min-w-0">
            <SheetTitle className="line-clamp-2 text-base">{name}</SheetTitle>
            <SheetDescription className="mt-1 font-semibold text-foreground">{formatRupees(price)}</SheetDescription>
          </div>
        </SheetHeader>

        <Tabs defaultValue="chart" className="gap-0">
          <TabsList variant="line" className="w-full justify-start gap-2 border-b border-border px-5">
            <TabsTrigger value="chart">{t("Size chart")}</TabsTrigger>
            <TabsTrigger value="measure">{t("How to measure")}</TabsTrigger>
          </TabsList>

          <TabsContent value="chart" className="p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">{t(chart.label)}</p>
              <div className="inline-flex rounded-full border border-border p-0.5 text-xs font-semibold" role="radiogroup" aria-label={t("Unit")}>
                {(["in", "cm"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    role="radio"
                    aria-checked={unit === u}
                    onClick={() => setUnit(u)}
                    className={cn("rounded-full px-3 py-1 transition-colors", unit === u ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm tabular-nums">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 text-left font-semibold">{t("Size")}</th>
                    {chart.columns.map((c) => (
                      <th key={c} scope="col" className="px-3 py-2.5 text-right font-semibold">
                        {t(c)} ({unit})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const out = isOut(r.size)
                    const on = selected?.toLowerCase() === r.size.toLowerCase()
                    return (
                      <tr
                        key={r.size}
                        aria-selected={on}
                        onClick={() => !out && sizes.length > 0 && onSelect(sizes.find((s) => s.toLowerCase() === r.size.toLowerCase()) ?? r.size)}
                        className={cn("border-t border-border", out ? "text-muted-foreground line-through" : sizes.length > 0 && "cursor-pointer hover:bg-muted/50", on && "bg-primary/10 font-semibold")}
                      >
                        <th scope="row" className="px-3 py-2.5 text-left font-semibold">
                          <span className="inline-flex items-center gap-2">
                            <span aria-hidden className={cn("size-3.5 rounded-full border", on ? "border-4 border-primary" : "border-muted-foreground/50")} />
                            {r.size}
                          </span>
                        </th>
                        {r.values.map((v, i) => (
                          <td key={chart.columns[i]} className="px-3 py-2.5 text-right">{unit === "in" ? v : toCm(v)}</td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{t("Garment measurements. A size may differ by about half an inch.")}</p>
          </TabsContent>

          <TabsContent value="measure" className="grid gap-4 p-5">
            <p className="text-sm text-muted-foreground">{t("Use a soft measuring tape and keep it snug, not tight. Or measure a piece you own that fits you well.")}</p>
            <ol className="grid gap-3">
              {chart.howTo.map((h, i) => (
                <li key={h.name} className="flex gap-3 rounded-xl border border-border p-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{t(h.name)}</span>
                    <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">{t(h.text)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}

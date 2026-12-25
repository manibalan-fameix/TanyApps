"use client"

import { ArrowDown01Icon, Image01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { matchesSearch } from "@/components/data-table/data-grid-filters"
import { DataTableRowActions, type RowAction } from "@/components/data-table/data-table-row-actions"
import { DataTableSearch } from "@/components/data-table/data-table-search"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { ToggleChip } from "@/components/app/toggle-chip"

export type PhoneProduct = { id: string; name: string; imageUrl: string | null; categoryId: string; price: number | null; mrp: number | null; stock: number | null; available: boolean }

const STEP = 30
/** At or under this many left, the count is worth a look. */
const LOW = 5
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`

/** The catalogue on a phone: a photo, a price and an in-stock switch per product. A tap opens the product. The spreadsheet is for wide screens. */
export function ProductsPhone({
  items,
  categories,
  itemsNoun,
  offLabel,
  onOpen,
  onAvailable,
  actions,
}: {
  items: PhoneProduct[]
  categories: { id: string; name: string }[]
  itemsNoun: string
  /** "Sold out", or "Paused" for a service. */
  offLabel: string
  onOpen: (id: string) => void
  onAvailable: (id: string, on: boolean) => void
  actions: (id: string) => (RowAction | false)[]
}) {
  const [search, setSearch] = useState("")
  const [chip, setChip] = useState("all")
  const [limit, setLimit] = useState(STEP)
  const nameOf = new Map(categories.map((c) => [c.id, c.name]))
  const off = items.filter((i) => !i.available).length
  const low = items.filter((i) => i.available && i.stock !== null && i.stock <= LOW).length
  const matches = items.filter(
    (i) =>
      (chip === "all" || (chip === "off" ? !i.available : chip === "low" ? i.available && i.stock !== null && i.stock <= LOW : i.categoryId === chip)) &&
      matchesSearch([i.name, nameOf.get(i.categoryId)], search.trim()),
  )
  const pick = (next: string) => {
    setChip(next)
    setLimit(STEP)
  }
  const chips = [
    { key: "all", label: "All", count: items.length },
    ...(off ? [{ key: "off", label: offLabel, count: off }] : []),
    ...(low ? [{ key: "low", label: "Low stock", count: low }] : []),
    ...categories.filter((c) => items.some((i) => i.categoryId === c.id)).map((c) => ({ key: c.id, label: c.name, count: undefined })),
  ]
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <DataTableSearch value={search} onChange={(v) => { setSearch(v); setLimit(STEP) }} placeholder={`Search ${itemsNoun}…`} />
      <div className="app-chips -mx-4 flex gap-2 overflow-x-auto px-4">
        {chips.map((c) => <ToggleChip key={c.key} on={chip === c.key} count={c.count} onClick={() => pick(c.key)}>{c.label}</ToggleChip>)}
      </div>
      {matches.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">No {itemsNoun} match.</p>
      ) : (
        <ul className="card-surface divide-y overflow-hidden">
          {matches.slice(0, limit).map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2.5 pr-2 pl-3">
              <button type="button" onClick={() => onOpen(i.id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left outline-none active:opacity-70 focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
                  {i.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <HugeiconsIcon icon={Image01Icon} strokeWidth={2} className="size-5 text-muted-foreground" />
                  )}
                </span>
                <span className="grid min-w-0 gap-0.5">
                  <span className="line-clamp-2 text-base leading-5 font-medium">{i.name}</span>
                  <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    {i.price !== null ? <span className="font-semibold">{rupees(i.price)}</span> : null}
                    {i.mrp ? <s className="text-xs text-muted-foreground">{rupees(i.mrp)}</s> : null}
                    <span className="truncate text-xs text-muted-foreground">
                      {!i.available ? offLabel : i.stock !== null ? `${i.stock} in stock` : nameOf.get(i.categoryId)}
                    </span>
                  </span>
                </span>
              </button>
              <Switch aria-label={`${i.name} is available`} checked={i.available} onCheckedChange={(on) => onAvailable(i.id, on)} />
              <DataTableRowActions label={`Actions for ${i.name}`} actions={actions(i.id)} />
            </li>
          ))}
        </ul>
      )}
      {matches.length > limit ? (
        <Button variant="outline" onClick={() => setLimit((n) => n + STEP)}>
          Show more ({(matches.length - limit).toLocaleString("en-IN")} left)
        <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" /></Button>
      ) : null}
    </div>
  )
}

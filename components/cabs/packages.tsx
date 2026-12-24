"use client"

import { PageHeader } from "@/components/admin/page-header"
import { SwitchRow } from "@/components/admin/switch-row"
import { useState } from "react"

import { MoneyField, TextField, useAction } from "@/components/cabs/kit"
import type { ClassOption } from "@/components/cabs/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { SimpleTable } from "@/components/data-table/simple-table"
import { QuickShareSheet } from "@/components/share/quick-share"
import { Textarea } from "@/components/ui/textarea"
import { deletePackage, savePackage } from "@/lib/cabs/admin-actions"
import { formatPaise, paiseToRupeesText } from "@/lib/cabs/money"
import { useNewParam } from "@/hooks/use-new-param"
import { Add01Icon, Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type PackageRow = { id: string; name: string; slug: string; description: string; days: number; itinerary: { day: number; title: string; description: string }[]; vehicleClassPrices: Record<string, number>; active: boolean }

type PkgForm = { name: string; description: string; days: string; itinerary: { day: number; title: string; description: string }[]; prices: Record<string, string>; active: boolean }

const blank = (classes: ClassOption[]): PkgForm => ({ name: "", description: "", days: "2", itinerary: [], prices: Object.fromEntries(classes.map((c) => [c.id, ""])), active: true })
const fromRow = (p: PackageRow, classes: ClassOption[]): PkgForm => ({ name: p.name, description: p.description, days: String(p.days), itinerary: p.itinerary, prices: Object.fromEntries(classes.map((c) => [c.id, paiseToRupeesText(p.vehicleClassPrices[c.id] ?? null)])), active: p.active })

function PackageForm({ initial, id, classes, onDone }: { initial: PkgForm; id: string | null; classes: ClassOption[]; onDone: () => void }) {
  const { run, pending, fieldErrors } = useAction()
  const [v, setV] = useState(initial)
  const setDay = (i: number, patch: Partial<PkgForm["itinerary"][number]>) => setV((x) => ({ ...x, itinerary: x.itinerary.map((d, k) => (k === i ? { ...d, ...patch } : d)) }))
  return (
    <FieldGroup>
      <TextField id="pk-name" label="Package name" value={v.name} onChange={(name) => setV({ ...v, name })} error={fieldErrors.name} placeholder="Pondicherry weekend" />
      <TextField id="pk-days" label="Days" value={v.days} onChange={(d) => setV({ ...v, days: d.replace(/\D/g, "") })} error={fieldErrors.days} inputMode="numeric" />
      <Field>
        <FieldLabel htmlFor="pk-desc">Description (optional)</FieldLabel>
        <Textarea id="pk-desc" value={v.description} maxLength={1000} onChange={(e) => setV({ ...v, description: e.target.value })} />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Price for each vehicle class (₹)</legend>
        <p className="text-xs text-muted-foreground">Leave a class blank if you do not offer this package in it.</p>
        {classes.map((c) => (
          <MoneyField key={c.id} id={`pk-price-${c.id}`} label={c.name} value={v.prices[c.id] ?? ""} onChange={(x) => setV({ ...v, prices: { ...v.prices, [c.id]: x } })} />
        ))}
        {fieldErrors.prices ? <p className="text-sm text-destructive">{fieldErrors.prices}</p> : null}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Itinerary</legend>
        {v.itinerary.map((d, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="grid grid-cols-[4rem_1fr] gap-2">
              <TextField id={`pk-d-${i}`} label="Day" value={String(d.day)} onChange={(x) => setDay(i, { day: Number(x.replace(/\D/g, "") || 1) })} inputMode="numeric" />
              <TextField id={`pk-t-${i}`} label="Title" value={d.title} onChange={(title) => setDay(i, { title })} />
            </div>
            <Textarea aria-label={`Day ${d.day} details`} value={d.description} maxLength={500} placeholder="What happens on this day" onChange={(e) => setDay(i, { description: e.target.value })} />
            <Button type="button" size="xs" variant="ghost" className="w-fit" onClick={() => setV({ ...v, itinerary: v.itinerary.filter((_, k) => k !== i) })}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />Remove day</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setV({ ...v, itinerary: [...v.itinerary, { day: v.itinerary.length + 1, title: "", description: "" }] })}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add a day</Button>
      </fieldset>
      <SwitchRow id="pk-active" label="Offer this package" checked={v.active} onChange={(on) => setV({ ...v, active: on })} />
      <Button className="w-fit" disabled={pending} onClick={() => run(() => savePackage(id, { name: v.name, description: v.description, days: Number(v.days || 0), itinerary: v.itinerary, prices: v.prices, active: v.active }), { success: id ? "Package saved." : "Package added.", onOk: onDone })}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
        {id ? "Save package" : "Add package"}
      </Button>
    </FieldGroup>
  )
}

export function PackagesManager({ header, rows, classes, owner }: { header: { title: string; description: string }; rows: PackageRow[]; classes: ClassOption[]; owner: boolean }) {
  const { run } = useAction()
  const [open, setOpen] = useState<PackageRow | "new" | null>(null)
  useNewParam(() => owner && setOpen("new"))
  const editing = open && open !== "new" ? open : null
  const [sharingId, setSharingId] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...header}>{owner ? <Button onClick={() => setOpen("new")}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add package</Button> : <p className="text-sm text-muted-foreground">Only the owner can change prices.</p>}</PageHeader>
      <div>
        <SimpleTable
          empty="No tour packages yet."
          columns={[{ title: "Package" }, { title: "Days" }, { title: "Prices" }, { title: "Status" }, ...(owner ? [{ title: "" }] : [])]}
          rows={rows.map((p) => ({
            id: p.id,
            cells: [
              <span key="name" className="font-medium">{p.name}</span>,
              p.days,
              <span key="prices" className="text-muted-foreground">{classes.filter((c) => p.vehicleClassPrices[c.id] !== undefined).map((c) => `${c.name} ${formatPaise(p.vehicleClassPrices[c.id])}`).join(" · ") || "No prices set"}</span>,
              p.active ? <Badge key="s" variant="live">Offered</Badge> : <Badge key="s" variant="secondary">Hidden</Badge>,
              ...(owner ? [<DataTableRowActions key="actions" label={`Actions for ${p.name}`} actions={[{ label: "Edit", onClick: () => setOpen(p) }, p.active && { label: "Share", onClick: () => setSharingId(p.id) }, { label: "Delete", destructive: true, confirm: { title: `Delete ${p.name}?` }, onClick: () => run(() => deletePackage(p.id), { success: "Package deleted." }) }]} />] : []),
            ],
          }))}
        />
      </div>
      <QuickShareSheet target={sharingId ? { type: "item", id: sharingId } : null} onClose={() => setSharingId(null)} />
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editing ? `Edit ${editing.name}` : "Add tour package"}</SheetTitle>
            <SheetDescription>A multi-day tour sold at a fixed price for each vehicle class.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">{open ? <PackageForm key={editing?.id ?? "new"} id={editing?.id ?? null} classes={classes} initial={editing ? fromRow(editing, classes) : blank(classes)} onDone={() => setOpen(null)} /> : null}</div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

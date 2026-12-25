"use client"

import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { type ColDef, type CustomCellRendererProps, DataGrid, optionsFilter } from "@/components/data-table/data-grid"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useNewParam } from "@/hooks/use-new-param"
import { addDiningTables, deleteDiningTable, editDiningTable, setDiningTableActive } from "@/lib/tables/actions"
import { toast } from "@/lib/toast"
import { Add01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

type Result = { ok: true } | { ok: false; error: string }

/** Runs a change, then shows its result and the new list. */
function useChange() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (change: () => Promise<Result>, done: string, after?: () => void) =>
    start(async () => {
      const res = await change()
      if (!res.ok) return void toast.error(res.error)
      toast.success(done)
      after?.()
      router.refresh()
    })
  return { pending, run }
}

/** Adds one table, or several of the same size, numbered in a row. */
export function AddTablesButton({ areas, count }: { areas: string[]; count: number }) {
  const { pending, run } = useChange()
  const [open, setOpen] = useState(false)
  const blank = { area: areas.at(-1) ?? "Main hall", seats: "4", prefix: "T", from: String(count + 1), count: "1" }
  const [v, setV] = useState(blank)
  const show = () => {
    setV(blank)
    setOpen(true)
  }
  useNewParam(show)
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value })
  const number = (key: "seats" | "from" | "count", label: string, max: number) => (
    <Field>
      <FieldLabel htmlFor={`at-${key}`}>{label}</FieldLabel>
      <Input id={`at-${key}`} type="number" inputMode="numeric" min={1} max={max} value={v[key]} onChange={set(key)} />
    </Field>
  )
  const [from, many] = [Number(v.from), Number(v.count)]
  const names = many > 1 ? `${v.prefix}${from} to ${v.prefix}${from + many - 1}` : `${v.prefix}${from}`
  return (
    <>
      <Button onClick={show}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add tables</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Add tables</SheetTitle>
            <SheetDescription>Add the tables of one size in one area, then repeat for the next size.</SheetDescription>
          </SheetHeader>
          <FieldGroup className="px-6">
            <Field>
              <FieldLabel htmlFor="at-area">Area</FieldLabel>
              <Input id="at-area" list="at-areas" maxLength={40} placeholder="Main hall, Rooftop, AC room" value={v.area} onChange={set("area")} />
              <datalist id="at-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              {number("seats", "Seats at each table", 50)}
              {number("count", "How many tables", 50)}
              <Field>
                <FieldLabel htmlFor="at-prefix">Name starts with</FieldLabel>
                <Input id="at-prefix" maxLength={10} value={v.prefix} onChange={set("prefix")} />
              </Field>
              {number("from", "First number", 999)}
            </div>
            <FieldDescription>You will add {names}.</FieldDescription>
          </FieldGroup>
          <SheetFooter>
            <Button disabled={pending} onClick={() => run(() => addDiningTables({ ...v, seats: Number(v.seats), from, count: many }), many > 1 ? `${many} tables added.` : "Table added.", () => setOpen(false))}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
              {pending ? "Adding..." : many > 1 ? `Add ${many} tables` : "Add table"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}

export type DiningTableRow = { id: string; name: string; area: string; seats: number; /** Whether guests can book it on the site. */ online: "yes" | "no" }
type Ctx = { edit: (row: DiningTableRow) => void; setOnline: (id: string, on: boolean) => void; remove: (id: string) => void }

const ONLINE = { yes: "Open", no: "Closed" }

export function DiningTablesGrid({ rows, owner }: { rows: DiningTableRow[]; owner: boolean }) {
  const { pending, run } = useChange()
  const [editing, setEditing] = useState<{ id: string; name: string; area: string; seats: string } | null>(null)
  const context: Ctx = {
    edit: (row) => setEditing({ ...row, seats: String(row.seats) }),
    setOnline: (id, on) => run(() => setDiningTableActive(id, on), on ? "Guests can book this table." : "Guests can no longer book this table."),
    remove: (id) => run(() => deleteDiningTable(id), "Table deleted."),
  }
  const columns = useMemo<ColDef<DiningTableRow>[]>(
    () => [
      { field: "name", headerName: "Table", width: 160, cellClass: "font-medium" },
      { field: "area", headerName: "Area", minWidth: 180, flex: 1, ...(optionsFilter({ options: [...new Set(rows.map((r) => r.area))] }) as Partial<ColDef<DiningTableRow>>) },
      { field: "seats", headerName: "Seats", width: 110 },
      {
        field: "online",
        headerName: "Online booking",
        width: 170,
        cellRenderer: ({ data }: CustomCellRendererProps<DiningTableRow>) => (data ? <Badge variant={data.online === "yes" ? "live" : "secondary"}>{ONLINE[data.online]}</Badge> : null),
        ...(optionsFilter({ options: ["yes", "no"], labels: ONLINE }) as Partial<ColDef<DiningTableRow>>),
      },
      ...(owner
        ? [
            {
              colId: "actions",
              headerName: "",
              width: 80,
              sortable: false,
              filter: false,
              pinned: "right",
              cellRenderer: ({ data, context: ctx }: CustomCellRendererProps<DiningTableRow, unknown, Ctx>) =>
                data ? (
                  <DataTableRowActions
                    label={`Actions for table ${data.name}`}
                    actions={[
                      { label: "Edit", onClick: () => ctx.edit(data) },
                      { label: "Online booking", value: data.online, options: [{ value: "yes", label: ONLINE.yes }, { value: "no", label: ONLINE.no }], onSelect: (v) => ctx.setOnline(data.id, v === "yes") },
                      { label: "Delete", destructive: true, confirm: { title: `Delete table ${data.name}?`, description: "Past bookings keep its name." }, onClick: () => ctx.remove(data.id) },
                    ]}
                  />
                ) : null,
            } as ColDef<DiningTableRow>,
          ]
        : []),
    ],
    [rows, owner],
  )
  return (
    <>
      <DataGrid<DiningTableRow> rows={rows} columns={columns} searchPlaceholder="Search tables…" noMatches="No tables match your filters." context={context} />
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Edit table</SheetTitle>
            <SheetDescription>Bookings already made keep the old name.</SheetDescription>
          </SheetHeader>
          {editing ? (
            <>
              <FieldGroup className="px-6">
                <Field>
                  <FieldLabel htmlFor="et-name">Table</FieldLabel>
                  <Input id="et-name" maxLength={14} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="et-area">Area</FieldLabel>
                  <Input id="et-area" maxLength={40} value={editing.area} onChange={(e) => setEditing({ ...editing, area: e.target.value })} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="et-seats">Seats</FieldLabel>
                  <Input id="et-seats" type="number" inputMode="numeric" min={1} max={50} value={editing.seats} onChange={(e) => setEditing({ ...editing, seats: e.target.value })} />
                </Field>
              </FieldGroup>
              <SheetFooter>
                <Button disabled={pending} onClick={() => run(() => editDiningTable(editing.id, { name: editing.name, area: editing.area, seats: Number(editing.seats) }), "Table saved.", () => setEditing(null))}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving..." : "Save table"}</Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}

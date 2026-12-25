"use client"

import { PageHeader } from "@/components/admin/page-header"
import { SwitchRow } from "@/components/admin/switch-row"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"

import { DocumentUpload, ExpiryBadge, ExpirySummary, FileLink, SelectField, TextField, istDateTime, localToIst, useAction } from "@/components/cabs/kit"
import type { BlockedRow, ClassOption, ClassRow, DocRow, VehicleRow } from "@/components/cabs/types"
import { type ColDef, type CustomCellRendererProps, DataGrid, optionsFilter } from "@/components/data-table/data-grid"
import { ImageUpload } from "@/components/restaurant/image-upload"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { DataTableRowActions, rowActionsColumn } from "@/components/data-table/data-table-row-actions"
import { SimpleTable } from "@/components/data-table/simple-table"
import { Textarea } from "@/components/ui/textarea"
import { addBlockedPeriod, addVehicleDocument, deleteBlockedPeriod, deleteVehicle, deleteVehicleClass, deleteVehicleDocument, requestClassImageUpload, saveVehicle, saveVehicleClass, setVehicleStatus } from "@/lib/cabs/admin-actions"
import { VEHICLE_DOC_LABEL, VEHICLE_DOC_TYPES } from "@/lib/cabs/schemas"
import { useNewParam } from "@/hooks/use-new-param"
import { Add01Icon, Calendar03Icon, Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const digits = (v: string) => v.replace(/\D/g, "")

// ---------- vehicle classes ----------

const emptyClass = { name: "", seats: "4", bags: "2", ac: true, description: "", imageUrl: "", sortOrder: "0", active: true }

function ClassForm({ initial, id, onDone }: { initial: typeof emptyClass; id: string | null; onDone: () => void }) {
  const { run, pending, fieldErrors } = useAction()
  const [v, setV] = useState(initial)
  return (
    <FieldGroup>
      <TextField id="vc-name" label="Class name" value={v.name} onChange={(name) => setV({ ...v, name })} error={fieldErrors.name} placeholder="Sedan" />
      <div className="grid grid-cols-2 gap-3">
        <TextField id="vc-seats" label="Seats" value={v.seats} onChange={(s) => setV({ ...v, seats: digits(s) })} error={fieldErrors.seats} inputMode="numeric" />
        <TextField id="vc-bags" label="Bags" value={v.bags} onChange={(b) => setV({ ...v, bags: digits(b) })} error={fieldErrors.bags} inputMode="numeric" />
      </div>
      <SwitchRow id="vc-ac" label="Air conditioned" checked={v.ac} onChange={(on) => setV({ ...v, ac: on })} />
      <Field>
        <FieldLabel htmlFor="vc-desc">Description (optional)</FieldLabel>
        <Textarea id="vc-desc" value={v.description} maxLength={300} placeholder="Examples: Toyota Etios, Maruti Dzire" onChange={(e) => setV({ ...v, description: e.target.value })} />
      </Field>
      <Field>
        <FieldLabel>Picture customers see (optional)</FieldLabel>
        <ClassPicture value={v.imageUrl} onChange={(imageUrl) => setV({ ...v, imageUrl })} />
      </Field>
      <TextField id="vc-sort" label="Order in the list" value={v.sortOrder} onChange={(s) => setV({ ...v, sortOrder: digits(s) })} inputMode="numeric" hint="Smaller numbers come first." />
      <SwitchRow id="vc-active" label="Offer this class to customers" checked={v.active} onChange={(on) => setV({ ...v, active: on })} />
      <Button
        className="w-fit"
        disabled={pending}
        onClick={() => run(() => saveVehicleClass(id, { ...v, seats: Number(v.seats), bags: Number(v.bags || 0), sortOrder: Number(v.sortOrder || 0) }), { success: id ? "Class saved." : "Class added.", onOk: onDone })}
      ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
        {id ? "Save class" : "Add class"}
      </Button>
    </FieldGroup>
  )
}

/** The picture of a class is a public photo, uploaded like a dish photo but through the cab action. */
function ClassPicture({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  return <ImageUpload kind="cab-class" label="picture" value={value} onChange={onChange} requestUpload={requestClassImageUpload} />
}

export function ClassesManager({ header, rows }: { header: { title: string; description: string }; rows: ClassRow[] }) {
  const { run } = useAction()
  const [open, setOpen] = useState<ClassRow | "new" | null>(null)
  useNewParam(() => setOpen("new"))
  const editing = open && open !== "new" ? open : null
  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...header}>
        <Button onClick={() => setOpen("new")}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add vehicle class</Button>
      </PageHeader>
      <div>
        <SimpleTable
          empty="No vehicle classes yet. Add your first one, such as Sedan. You need it before you can add vehicles or prices."
          columns={[{ title: "Class" }, { title: "Seats" }, { title: "Bags" }, { title: "AC" }, { title: "Vehicles" }, { title: "Status" }, { title: "" }]}
          rows={rows.map((r) => ({
            id: r.id,
            cells: [
              <span key="name" className="font-medium">{r.name}</span>,
              r.seats,
              r.bags,
              r.ac ? "Yes" : "No",
              r.vehicles,
              r.active ? <Badge key="s" variant="live">Offered</Badge> : <Badge key="s" variant="secondary">Hidden</Badge>,
              <DataTableRowActions key="actions" label={`Actions for ${r.name}`} actions={[{ label: "Edit", onClick: () => setOpen(r) }, { label: "Delete", destructive: true, confirm: { title: `Delete ${r.name}?` }, onClick: () => run(() => deleteVehicleClass(r.id), { success: "Class deleted." }) }]} />,
            ],
          }))}
        />
      </div>
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editing ? `Edit ${editing.name}` : "Add vehicle class"}</SheetTitle>
            <SheetDescription>What a customer chooses: seats, bags and a picture. The vehicles and the prices are set separately.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">
            {open ? (
              <ClassForm
                key={editing?.id ?? "new"}
                id={editing?.id ?? null}
                initial={editing ? { name: editing.name, seats: String(editing.seats), bags: String(editing.bags), ac: editing.ac, description: editing.description, imageUrl: editing.imageUrl, sortOrder: String(editing.sortOrder), active: editing.active } : emptyClass}
                onDone={() => setOpen(null)}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

// ---------- vehicles ----------

const FUELS = [{ value: "", label: "Not set" }, ...["petrol", "diesel", "cng", "electric", "hybrid"].map((f) => ({ value: f, label: f.toUpperCase() === "CNG" ? "CNG" : f[0].toUpperCase() + f.slice(1) }))]
const OWNERSHIP = [{ value: "own", label: "Owned" }, { value: "attached", label: "Attached (owner-driver)" }]
const VEHICLE_STATUS = [{ value: "active", label: "Active" }, { value: "maintenance", label: "In maintenance" }, { value: "inactive", label: "Inactive" }]

export function VehicleForm({ initial, id, classes, onDone }: { initial?: VehicleRow; id: string | null; classes: ClassOption[]; onDone: (id?: string) => void }) {
  const { run, pending, fieldErrors } = useAction()
  const [v, setV] = useState({
    classId: initial?.classId ?? classes[0]?.id ?? "",
    reg: initial?.reg ?? "",
    makeModel: initial?.makeModel ?? "",
    year: initial?.year ? String(initial.year) : "",
    colour: initial?.colour ?? "",
    fuel: initial?.fuel ?? "",
    ownership: initial?.ownership ?? "own",
    odometerKm: String(initial?.odometerKm ?? 0),
    status: initial?.status ?? "active",
  })
  if (classes.length === 0) return <Alert><AlertTitle>Add a vehicle class first</AlertTitle><AlertDescription>Every vehicle belongs to a class such as Sedan or SUV.</AlertDescription></Alert>
  return (
    <FieldGroup>
      <SelectField id="vh-class" label="Class" value={v.classId} onChange={(classId) => setV({ ...v, classId })} options={classes.map((c) => ({ value: c.id, label: c.name }))} error={fieldErrors.classId} />
      <TextField id="vh-reg" label="Registration number" value={v.reg} onChange={(reg) => setV({ ...v, reg: reg.toUpperCase() })} error={fieldErrors.reg} placeholder="TN 09 AB 1234" autoCapitalize="characters" />
      <TextField id="vh-make" label="Make and model" value={v.makeModel} onChange={(makeModel) => setV({ ...v, makeModel })} error={fieldErrors.makeModel} placeholder="Toyota Etios" />
      <div className="grid grid-cols-2 gap-3">
        <TextField id="vh-year" label="Year (optional)" value={v.year} onChange={(y) => setV({ ...v, year: digits(y).slice(0, 4) })} error={fieldErrors.year} inputMode="numeric" />
        <TextField id="vh-colour" label="Colour (optional)" value={v.colour} onChange={(colour) => setV({ ...v, colour })} error={fieldErrors.colour} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SelectField id="vh-fuel" label="Fuel" value={v.fuel} onChange={(fuel) => setV({ ...v, fuel })} options={FUELS} />
        <SelectField id="vh-own" label="Ownership" value={v.ownership} onChange={(ownership) => setV({ ...v, ownership: ownership as "own" | "attached" })} options={OWNERSHIP} />
      </div>
      <TextField id="vh-odo" label="Odometer (km)" value={v.odometerKm} onChange={(o) => setV({ ...v, odometerKm: digits(o) })} error={fieldErrors.odometerKm} inputMode="numeric" />
      <SelectField id="vh-status" label="Status" value={v.status} onChange={(status) => setV({ ...v, status: status as VehicleRow["status"] })} options={VEHICLE_STATUS} />
      <Button
        className="w-fit"
        disabled={pending}
        onClick={() =>
          run(() => saveVehicle(id, { ...v, year: v.year ? Number(v.year) : null, fuel: v.fuel || null, odometerKm: Number(v.odometerKm || 0) }), {
            success: id ? "Vehicle saved." : "Vehicle added.",
            onOk: (r) => onDone((r as { id?: string }).id),
          })
        }
      ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
        {id ? "Save vehicle" : "Add vehicle"}
      </Button>
    </FieldGroup>
  )
}

const STATUS_BADGE: Record<VehicleRow["status"], "live" | "secondary"> = { active: "live", maintenance: "secondary", inactive: "secondary" }

export function VehiclesGrid({ header, rows, classes, usage }: { header: { title: string; description: string }; rows: VehicleRow[]; classes: ClassOption[]; usage: { used: number; limit: number } }) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const full = usage.used >= usage.limit
  useNewParam(() => setAdding(!full))
  const columns = useMemo<ColDef<VehicleRow>[]>(
    () => [
      {
        field: "makeModel",
        headerName: "Vehicle",
        minWidth: 200,
        flex: 1,
        cellRenderer: ({ data }: CustomCellRendererProps<VehicleRow>) =>
          data ? (
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-medium">{data.makeModel}</span>
              <span className="font-mono text-xs text-muted-foreground">{data.reg}</span>
            </div>
          ) : null,
      },
      { field: "className", headerName: "Class", width: 140 },
      { field: "ownership", headerName: "Ownership", width: 120, valueFormatter: (p) => (p.value === "own" ? "Owned" : "Attached") },
      { field: "odometerKm", headerName: "Odometer", width: 120, valueFormatter: (p) => `${Number(p.value).toLocaleString("en-IN")} km` },
      { field: "docs", headerName: "Documents", width: 220, sortable: false, cellRenderer: ({ data }: CustomCellRendererProps<VehicleRow>) => (data ? <ExpirySummary {...data.docs} /> : null) },
      {
        field: "status",
        headerName: "Status",
        width: 140,
        cellRenderer: ({ data }: CustomCellRendererProps<VehicleRow>) => (data ? <Badge variant={STATUS_BADGE[data.status]} className="capitalize">{data.status}</Badge> : null),
        ...(optionsFilter({ options: ["active", "maintenance", "inactive"] }) as Partial<ColDef<VehicleRow>>),
      },
      rowActionsColumn<VehicleRow>((r) => ({ label: `Actions for ${r.makeModel}`, actions: [{ label: "View", href: `/cabs/vehicles/${r.id}` }] })),
    ],
    [],
  )
  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...header}>
        <Button disabled={full || classes.length === 0} onClick={() => setAdding(true)}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add vehicle</Button>
      </PageHeader>
      {classes.length === 0 ? (
        <Alert>
          <AlertTitle>Add a vehicle class first</AlertTitle>
          <AlertDescription>
            Every vehicle belongs to a class such as Sedan or SUV. <Link className="font-medium underline" href="/cabs/vehicle-classes">Open Vehicle classes</Link>
          </AlertDescription>
        </Alert>
      ) : null}
      {full ? (
        <Alert>
          <AlertTitle>You are using all {usage.limit} vehicles on your plan</AlertTitle>
          <AlertDescription>
            Upgrade to add more. <Link className="font-medium underline" href="/settings/billing">See plans</Link>
          </AlertDescription>
        </Alert>
      ) : null}
      <DataGrid<VehicleRow>
        rows={rows}
        columns={columns}
        tabs={[{ key: "all", label: "All" }, { key: "active", label: "Active" }, { key: "maintenance", label: "Maintenance" }, { key: "inactive", label: "Inactive" }]}
        searchPlaceholder="Search vehicles…"
        noMatches="No vehicles match your filters."
      />
      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Add vehicle</SheetTitle>
            <SheetDescription>{usage.used} of {usage.limit} vehicles used on your plan. Add documents after saving.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">{adding ? <VehicleForm id={null} classes={classes} onDone={(id) => { setAdding(false); if (id) router.push(`/cabs/vehicles/${id}`) }} /> : null}</div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

export function VehicleActions({ id, status, name }: { id: string; status: VehicleRow["status"]; name: string }) {
  const router = useRouter()
  const { run } = useAction()
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "maintenance" ? <Button variant="outline" size="sm" onClick={() => run(() => setVehicleStatus(id, "maintenance"), { success: "Marked as in maintenance." })}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Mark in maintenance</Button> : null}
      {status !== "active" ? <Button variant="outline" size="sm" onClick={() => run(() => setVehicleStatus(id, "active"), { success: "Marked active." })}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Mark active</Button> : null}
      <Button variant="ghost" size="sm" onClick={() => run(() => deleteVehicle(id), { success: "Vehicle deleted.", confirm: `Delete ${name}? Its documents are deleted too.`, onOk: () => router.push("/cabs/vehicles") })}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />Delete vehicle</Button>
    </div>
  )
}

// ---------- documents ----------

const DOC_OPTIONS = VEHICLE_DOC_TYPES.map((t) => ({ value: t, label: VEHICLE_DOC_LABEL[t] }))

export function VehicleDocuments({ vehicleId, docs, storageReady }: { vehicleId: string; docs: DocRow[]; storageReady: boolean }) {
  const { run, pending, fieldErrors } = useAction()
  const [adding, setAdding] = useState(false)
  const [v, setV] = useState({ type: "insurance", number: "", validFrom: "", validTill: "", fileKey: "" })
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="type-subsection">Documents</h2>
        <Button size="sm" onClick={() => setAdding((a) => !a)}>{adding ? "Cancel" : "Add document"}</Button>
      </div>
      {!storageReady ? <Alert><AlertTitle>File uploads are not set up yet</AlertTitle><AlertDescription>You can still record numbers and expiry dates. Scans need a private storage bucket (R2_PRIVATE_BUCKET).</AlertDescription></Alert> : null}
      {adding ? (
        <div className="card-surface p-6">
          <FieldGroup>
            <SelectField id="vd-type" label="Document" value={v.type} onChange={(type) => setV({ ...v, type })} options={DOC_OPTIONS} error={fieldErrors.type} />
            <TextField id="vd-number" label="Number (optional)" value={v.number} onChange={(number) => setV({ ...v, number })} error={fieldErrors.number} placeholder="Policy or certificate number" />
            <div className="grid grid-cols-2 gap-3">
              <TextField id="vd-from" label="Valid from (optional)" type="date" value={v.validFrom} onChange={(validFrom) => setV({ ...v, validFrom })} error={fieldErrors.validFrom} />
              <TextField id="vd-till" label="Valid till" type="date" value={v.validTill} onChange={(validTill) => setV({ ...v, validTill })} error={fieldErrors.validTill} hint="Leave blank if it does not expire." />
            </div>
            {storageReady ? <DocumentUpload kind="vehicle-doc" value={v.fileKey} onChange={(fileKey) => setV({ ...v, fileKey })} error={fieldErrors.fileKey} /> : null}
            <Button className="w-fit" disabled={pending} onClick={() => run(() => addVehicleDocument(vehicleId, v), { success: "Document added.", onOk: () => { setAdding(false); setV({ type: "insurance", number: "", validFrom: "", validTill: "", fileKey: "" }) } })}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Save document</Button>
          </FieldGroup>
        </div>
      ) : null}
      <div>
        <SimpleTable
          empty="No documents yet. Add the RC, insurance, permit and fitness certificate so you hear before they expire."
          columns={[{ title: "Document" }, { title: "Number" }, { title: "Valid till" }, { title: "Status" }, { title: "File" }, { title: "" }]}
          rows={docs.map((d) => ({
            id: d.id,
            cells: [
              <span key="type" className="font-medium">{d.typeLabel}</span>,
              d.number || "—",
              d.validTill ?? "—",
              <ExpiryBadge key="status" status={d.status} />,
              <FileLink key="file" fileKey={d.fileKey} />,
              <DataTableRowActions key="actions" label={`Actions for the ${d.typeLabel}`} actions={[{ label: "Delete", destructive: true, confirm: { title: `Delete the ${d.typeLabel}?` }, onClick: () => run(() => deleteVehicleDocument(d.id), { success: "Document deleted." }) }]} />,
            ],
          }))}
        />
      </div>
    </div>
  )
}

// ---------- blocked periods ----------

export function BlockedPeriods({ resourceType, resourceId, rows }: { resourceType: "vehicle" | "driver"; resourceId: string; rows: BlockedRow[] }) {
  const { run, pending, fieldErrors } = useAction()
  const [adding, setAdding] = useState(false)
  const [v, setV] = useState({ startsAt: "", endsAt: "", reason: "" })
  const label = resourceType === "vehicle" ? "Maintenance and unavailable times" : "Leave and unavailable times"
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="type-subsection">{label}</h2>
        <Button size="sm" onClick={() => setAdding((a) => !a)}>{adding ? "Cancel" : "Block a time"}</Button>
      </div>
      {adding ? (
        <div className="card-surface p-6">
          <FieldGroup>
            <div className="grid grid-cols-2 gap-3">
              <TextField id="bp-from" label="From (India time)" type="datetime-local" value={v.startsAt} onChange={(startsAt) => setV({ ...v, startsAt })} error={fieldErrors.startsAt} />
              <TextField id="bp-to" label="Until (India time)" type="datetime-local" value={v.endsAt} onChange={(endsAt) => setV({ ...v, endsAt })} error={fieldErrors.endsAt} />
            </div>
            <TextField id="bp-reason" label="Reason (optional)" value={v.reason} onChange={(reason) => setV({ ...v, reason })} placeholder={resourceType === "vehicle" ? "Service, accident repair" : "Leave"} />
            <Button className="w-fit" disabled={pending} onClick={() => run(() => addBlockedPeriod({ resourceType, resourceId, startsAt: localToIst(v.startsAt), endsAt: localToIst(v.endsAt), reason: v.reason }), { success: "Time blocked.", onOk: () => { setAdding(false); setV({ startsAt: "", endsAt: "", reason: "" }) } })}><HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" />Block this time</Button>
          </FieldGroup>
        </div>
      ) : null}
      <div>
        <SimpleTable
          empty="Nothing blocked. Trips can be given at any time."
          columns={[{ title: "Blocked" }, { title: "Reason" }, { title: "" }]}
          rows={rows.map((b) => ({
            id: b.id,
            cells: [
              `${istDateTime(b.startsAt)} → ${istDateTime(b.endsAt)}`,
              <span key="why" className="text-muted-foreground">{b.reason || "—"}</span>,
              <DataTableRowActions key="actions" label="Blocked period actions" actions={[{ label: "Remove", destructive: true, confirm: { title: "Remove this blocked period?" }, onClick: () => run(() => deleteBlockedPeriod(b.id), { success: "Removed." }) }]} />,
            ],
          }))}
        />
      </div>
    </div>
  )
}


/** The edit form on a vehicle's own page. Saving refreshes the page's data (useAction does that), so nothing else is needed. */
export function VehicleEditCard({ vehicle, classes }: { vehicle: VehicleRow; classes: ClassOption[] }) {
  return (
    <div className="card-surface p-6">
      <h2 className="mb-3 type-subsection">Details</h2>
      <VehicleForm id={vehicle.id} initial={vehicle} classes={classes} onDone={() => {}} />
    </div>
  )
}

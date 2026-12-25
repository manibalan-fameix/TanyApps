"use client"

import { PageHeader } from "@/components/admin/page-header"
import { SwitchRow } from "@/components/admin/switch-row"
import { ToggleChip } from "@/components/app/toggle-chip"
import { useState } from "react"

import { MoneyField, SelectField, TextField, useAction } from "@/components/cabs/kit"
import type { ClassOption } from "@/components/cabs/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { SimpleTable } from "@/components/data-table/simple-table"
import { deleteRateCard, deleteSurcharge, saveRateCard, saveSurcharge, setRateCardActive, setSurchargeActive } from "@/lib/cabs/admin-actions"
import type { FareSurcharge } from "@/lib/cabs/fare"
import { formatPaise, paiseToRupeesText, bpsToPercentText } from "@/lib/cabs/money"
import type { StoredRateCard } from "@/lib/cabs/rate-cards"
import { TRIP_TYPE_LABEL } from "@/lib/cabs/schemas"
import { STATES } from "@/lib/cabs/states"
import { useNewParam } from "@/hooks/use-new-param"
import { Add01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const digits = (v: string) => v.replace(/\D/g, "")
const RATE_TRIP_TYPES = ["airport", "outstation_one_way", "outstation_round", "local_hourly"] as const
type RateTrip = (typeof RATE_TRIP_TYPES)[number]

// ---------- rate cards ----------

type CardForm = { vehicleClassId: string; tripType: RateTrip; basePaise: string; perKmPaise: string; minKmPerDay: string; bataPerDayPaise: string; packageHours: string; packageKm: string; extraKmPaise: string; extraHourPaise: string; validFrom: string; validTo: string; active: boolean }

const blankCard = (classId: string): CardForm => ({ vehicleClassId: classId, tripType: "airport", basePaise: "", perKmPaise: "", minKmPerDay: "", bataPerDayPaise: "", packageHours: "", packageKm: "", extraKmPaise: "", extraHourPaise: "", validFrom: "", validTo: "", active: true })

const fromCard = (c: StoredRateCard): CardForm => ({
  vehicleClassId: c.vehicleClassId,
  tripType: c.tripType as RateTrip,
  basePaise: paiseToRupeesText(c.basePaise),
  perKmPaise: paiseToRupeesText(c.perKmPaise),
  minKmPerDay: c.minKmPerDay?.toString() ?? "",
  bataPerDayPaise: paiseToRupeesText(c.bataPerDayPaise),
  packageHours: c.packageHours?.toString() ?? "",
  packageKm: c.packageKm?.toString() ?? "",
  extraKmPaise: paiseToRupeesText(c.extraKmPaise),
  extraHourPaise: paiseToRupeesText(c.extraHourPaise),
  validFrom: c.validFrom ?? "",
  validTo: c.validTo ?? "",
  active: c.active,
})

function RateCardForm({ initial, id, classes, onDone }: { initial: CardForm; id: string | null; classes: ClassOption[]; onDone: () => void }) {
  const { run, pending, fieldErrors } = useAction()
  const [v, setV] = useState(initial)
  const set = (patch: Partial<CardForm>) => setV((x) => ({ ...x, ...patch }))
  const t = v.tripType
  const num = (s: string) => (s === "" ? undefined : Number(s))
  return (
    <FieldGroup>
      <SelectField id="rc-class" label="Vehicle class" value={v.vehicleClassId} onChange={(vehicleClassId) => set({ vehicleClassId })} options={classes.map((c) => ({ value: c.id, label: c.name }))} error={fieldErrors.vehicleClassId} />
      <SelectField id="rc-type" label="Trip type" value={t} onChange={(tripType) => set({ tripType: tripType as RateTrip })} options={RATE_TRIP_TYPES.map((x) => ({ value: x, label: TRIP_TYPE_LABEL[x] }))} />

      {t === "airport" ? (
        <>
          <MoneyField id="rc-base" label="Base fare (₹)" optional value={v.basePaise} onChange={(basePaise) => set({ basePaise })} error={fieldErrors.basePaise} hint="Charged on every airport trip, before the distance." />
          <MoneyField id="rc-km" label="Rate per km (₹)" value={v.perKmPaise} onChange={(perKmPaise) => set({ perKmPaise })} error={fieldErrors.perKmPaise} />
        </>
      ) : null}
      {t === "outstation_one_way" || t === "outstation_round" ? (
        <>
          <MoneyField id="rc-km" label="Rate per km (₹)" value={v.perKmPaise} onChange={(perKmPaise) => set({ perKmPaise })} error={fieldErrors.perKmPaise} />
          <TextField id="rc-min" label="Minimum km per day" value={v.minKmPerDay} onChange={(m) => set({ minKmPerDay: digits(m) })} error={fieldErrors.minKmPerDay} inputMode="numeric" hint="Each day of the trip is billed for at least this many km." />
          <MoneyField id="rc-bata" label="Driver allowance per day (₹)" optional value={v.bataPerDayPaise} onChange={(bataPerDayPaise) => set({ bataPerDayPaise })} error={fieldErrors.bataPerDayPaise} />
        </>
      ) : null}
      {t === "local_hourly" ? (
        <>
          <MoneyField id="rc-pkg" label="Package price (₹)" value={v.basePaise} onChange={(basePaise) => set({ basePaise })} error={fieldErrors.basePaise} />
          <div className="grid grid-cols-2 gap-3">
            <TextField id="rc-hrs" label="Hours included" value={v.packageHours} onChange={(h) => set({ packageHours: digits(h) })} error={fieldErrors.packageHours} inputMode="numeric" />
            <TextField id="rc-pkm" label="Km included" value={v.packageKm} onChange={(k) => set({ packageKm: digits(k) })} error={fieldErrors.packageKm} inputMode="numeric" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <MoneyField id="rc-xkm" label="Extra km (₹ per km)" optional value={v.extraKmPaise} onChange={(extraKmPaise) => set({ extraKmPaise })} error={fieldErrors.extraKmPaise} />
            <MoneyField id="rc-xhr" label="Extra hour (₹ per hour)" optional value={v.extraHourPaise} onChange={(extraHourPaise) => set({ extraHourPaise })} error={fieldErrors.extraHourPaise} />
          </div>
        </>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <TextField id="rc-from" label="Valid from (optional)" type="date" value={v.validFrom} onChange={(validFrom) => set({ validFrom })} error={fieldErrors.validFrom} />
        <TextField id="rc-to" label="Valid to (optional)" type="date" value={v.validTo} onChange={(validTo) => set({ validTo })} error={fieldErrors.validTo} />
      </div>
      <SwitchRow id="rc-active" label="In use" checked={v.active} onChange={(on) => set({ active: on })} />
      <Button
        className="w-fit"
        disabled={pending}
        onClick={() =>
          run(
            () =>
              saveRateCard(id, {
                vehicleClassId: v.vehicleClassId,
                tripType: t,
                basePaise: v.basePaise,
                perKmPaise: v.perKmPaise,
                minKmPerDay: num(v.minKmPerDay),
                bataPerDayPaise: v.bataPerDayPaise,
                packageHours: num(v.packageHours),
                packageKm: num(v.packageKm),
                extraKmPaise: v.extraKmPaise,
                extraHourPaise: v.extraHourPaise,
                validFrom: v.validFrom,
                validTo: v.validTo,
                active: v.active,
              }),
            { success: id ? "Rate card saved." : "Rate card added.", onOk: onDone },
          )
        }
      ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
        {id ? "Save rate card" : "Add rate card"}
      </Button>
    </FieldGroup>
  )
}

function summary(c: StoredRateCard): string {
  const bits: string[] = []
  if (c.tripType === "airport") {
    if (c.basePaise) bits.push(`${formatPaise(c.basePaise)} base`)
    bits.push(`${formatPaise(c.perKmPaise)}/km`)
  } else if (c.tripType === "local_hourly") {
    bits.push(`${c.packageHours} hr / ${c.packageKm} km for ${formatPaise(c.basePaise)}`)
    if (c.extraKmPaise !== null) bits.push(`${formatPaise(c.extraKmPaise)}/extra km`)
    if (c.extraHourPaise !== null) bits.push(`${formatPaise(c.extraHourPaise)}/extra hr`)
  } else {
    bits.push(`${formatPaise(c.perKmPaise)}/km`, `min ${c.minKmPerDay} km/day`)
    if (c.bataPerDayPaise) bits.push(`${formatPaise(c.bataPerDayPaise)}/day allowance`)
  }
  return bits.join(" · ")
}

export function RateCardsManager({ header, cards, classes, owner }: { header: { title: string; description: string }; cards: StoredRateCard[]; classes: ClassOption[]; owner: boolean }) {
  const { run } = useAction()
  const [open, setOpen] = useState<StoredRateCard | "new" | null>(null)
  useNewParam(() => owner && setOpen("new"))
  const editing = open && open !== "new" ? open : null
  const className = new Map(classes.map((c) => [c.id, c.name]))
  if (classes.length === 0) return <div className="flex flex-col gap-6"><PageHeader {...header} /><Alert><AlertTitle>Add a vehicle class first</AlertTitle><AlertDescription>Prices belong to a class such as Sedan or SUV.</AlertDescription></Alert></div>
  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...header}>{owner ? <Button onClick={() => setOpen("new")}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add rate card</Button> : <p className="text-sm text-muted-foreground">Only the owner can change prices.</p>}</PageHeader>
      <div>
        <SimpleTable
          empty="No rate cards yet. Nothing can be priced until you add one: this app never assumes a price."
          columns={[{ title: "Class" }, { title: "Trip type" }, { title: "Rates" }, { title: "Valid" }, { title: "Status" }, ...(owner ? [{ title: "" }] : [])]}
          rows={cards.map((c) => ({
            id: c.id,
            cells: [
              <span key="class" className="font-medium">{className.get(c.vehicleClassId) ?? "—"}</span>,
              TRIP_TYPE_LABEL[c.tripType],
              <span key="rates" className="text-muted-foreground">{summary(c)}</span>,
              <span key="valid" className="text-muted-foreground">{c.validFrom || c.validTo ? `${c.validFrom ?? "…"} to ${c.validTo ?? "…"}` : "Always"}</span>,
              c.active ? <Badge key="s" variant="live">In use</Badge> : <Badge key="s" variant="secondary">Off</Badge>,
              ...(owner ? [<DataTableRowActions key="actions" label="Rate card actions" actions={[{ label: "Edit", onClick: () => setOpen(c) }, { label: "Status", value: c.active ? "on" : "off", options: [{ value: "on", label: "In use" }, { value: "off", label: "Off" }], onSelect: (v) => run(() => setRateCardActive(c.id, v === "on"), { success: v === "on" ? "Switched on." : "Switched off." }) }, { label: "Delete", destructive: true, confirm: { title: "Delete this rate card?" }, onClick: () => run(() => deleteRateCard(c.id), { success: "Rate card deleted." }) }]} />] : []),
            ],
          }))}
        />
      </div>
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editing ? "Edit rate card" : "Add rate card"}</SheetTitle>
            <SheetDescription>One card per vehicle class and trip type. Tour packages are priced under Tour packages.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">{open ? <RateCardForm key={editing?.id ?? "new"} id={editing?.id ?? null} classes={classes} initial={editing ? fromCard(editing) : blankCard(classes[0].id)} onDone={() => setOpen(null)} /> : null}</div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

// ---------- extra charges ----------

const KINDS = [
  { value: "night", label: "Night charge" },
  { value: "hill", label: "Hill / ghat charge" },
  { value: "permit", label: "State permit" },
  { value: "airport", label: "Airport entry / parking" },
  { value: "festival", label: "Festival / peak season" },
]
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label]))

type ChargeForm = { kind: string; label: string; mode: "flat" | "percent"; amount: string; states: string[]; places: string; nightStart: string; nightEnd: string; from: string; to: string; classIds: string[]; active: boolean }

const blankCharge: ChargeForm = { kind: "night", label: "", mode: "flat", amount: "", states: [], places: "", nightStart: "", nightEnd: "", from: "", to: "", classIds: [], active: true }
const fromCharge = (s: FareSurcharge & { active: boolean }): ChargeForm => ({
  kind: s.kind,
  label: s.label,
  mode: s.amountPaise !== null ? "flat" : "percent",
  amount: s.amountPaise !== null ? paiseToRupeesText(s.amountPaise) : bpsToPercentText(s.bps),
  states: s.scope.states ?? [],
  places: (s.scope.places ?? []).join(", "),
  nightStart: s.scope.window?.start ?? "",
  nightEnd: s.scope.window?.end ?? "",
  from: s.scope.dateRanges?.[0]?.from ?? "",
  to: s.scope.dateRanges?.[0]?.to ?? "",
  classIds: s.scope.vehicleClassIds ?? [],
  active: s.active,
})

function ChargeFormView({ initial, id, classes, onDone }: { initial: ChargeForm; id: string | null; classes: ClassOption[]; onDone: () => void }) {
  const { run, pending, fieldErrors } = useAction()
  const [v, setV] = useState(initial)
  const set = (patch: Partial<ChargeForm>) => setV((x) => ({ ...x, ...patch }))
  const toggle = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
  return (
    <FieldGroup>
      <SelectField id="sc-kind" label="Kind of charge" value={v.kind} onChange={(kind) => set({ kind })} options={KINDS} />
      <TextField id="sc-label" label="Name shown on the fare" value={v.label} onChange={(label) => set({ label })} error={fieldErrors.label} placeholder={KIND_LABEL[v.kind]} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField id="sc-mode" label="Charged as" value={v.mode} onChange={(mode) => set({ mode: mode as "flat" | "percent" })} options={[{ value: "flat", label: "A flat amount (₹)" }, { value: "percent", label: "A percentage of the fare" }]} />
        <TextField id="sc-amount" label={v.mode === "flat" ? "Amount (₹)" : "Percent"} value={v.amount} onChange={(a) => set({ amount: a.replace(/[^\d.]/g, "") })} error={fieldErrors.amount} inputMode="decimal" />
      </div>
      {v.kind === "night" ? (
        <div className="grid grid-cols-2 gap-3">
          <TextField id="sc-ns" label="Night starts (optional)" value={v.nightStart} onChange={(nightStart) => set({ nightStart })} placeholder="22:00" hint="Blank uses your fare settings." />
          <TextField id="sc-ne" label="Night ends (optional)" value={v.nightEnd} onChange={(nightEnd) => set({ nightEnd })} placeholder="06:00" error={fieldErrors.scope} />
        </div>
      ) : null}
      {v.kind === "permit" ? (
        <Field>
          <FieldLabel>Charged when the trip enters (none picked = any other state)</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {STATES.map((s) => (
              <ToggleChip key={s.code} on={v.states.includes(s.code)} onClick={() => set({ states: toggle(v.states, s.code) })}>{s.code}</ToggleChip>
            ))}
          </div>
        </Field>
      ) : null}
      {v.kind === "hill" ? <TextField id="sc-places" label="Places it applies to" value={v.places} onChange={(places) => set({ places })} placeholder="Kodaikanal, Ooty, Yercaud" hint="Separate places with commas. The charge applies when the trip goes to one of them." /> : null}
      {v.kind === "festival" ? (
        <div className="grid grid-cols-2 gap-3">
          <TextField id="sc-from" label="From date" type="date" value={v.from} onChange={(from) => set({ from })} error={fieldErrors.scope} />
          <TextField id="sc-to" label="To date" type="date" value={v.to} onChange={(to) => set({ to })} />
        </div>
      ) : null}
      <Field>
        <FieldLabel>Only for these vehicle classes (none picked = all)</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {classes.map((c) => (
            <ToggleChip key={c.id} on={v.classIds.includes(c.id)} onClick={() => set({ classIds: toggle(v.classIds, c.id) })}>{c.name}</ToggleChip>
          ))}
        </div>
      </Field>
      <SwitchRow id="sc-active" label="In use" checked={v.active} onChange={(on) => set({ active: on })} />
      <Button
        className="w-fit"
        disabled={pending}
        onClick={() =>
          run(
            () =>
              saveSurcharge(id, {
                kind: v.kind,
                label: v.label,
                mode: v.mode,
                amount: v.amount,
                active: v.active,
                scope: {
                  states: v.kind === "permit" ? v.states : [],
                  places: v.kind === "hill" ? v.places.split(",").map((p) => p.trim()).filter(Boolean) : [],
                  window: v.kind === "night" && v.nightStart && v.nightEnd ? { start: v.nightStart, end: v.nightEnd } : null,
                  dateRanges: v.kind === "festival" && v.from ? [{ from: v.from, to: v.to || v.from }] : [],
                  vehicleClassIds: v.classIds,
                },
              }),
            { success: id ? "Charge saved." : "Charge added.", onOk: onDone },
          )
        }
      ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
        {id ? "Save charge" : "Add charge"}
      </Button>
    </FieldGroup>
  )
}

export type ChargeRow = FareSurcharge & { active: boolean }

export function SurchargesManager({ header, rows, classes, owner }: { header: { title: string; description: string }; rows: ChargeRow[]; classes: ClassOption[]; owner: boolean }) {
  const { run } = useAction()
  const [open, setOpen] = useState<ChargeRow | "new" | null>(null)
  useNewParam(() => owner && setOpen("new"))
  const editing = open && open !== "new" ? open : null
  const describe = (s: ChargeRow) => {
    const bits: string[] = []
    if (s.scope.states?.length) bits.push(`entering ${s.scope.states.join(", ")}`)
    if (s.scope.places?.length) bits.push(`to ${s.scope.places.join(", ")}`)
    if (s.scope.window) bits.push(`${s.scope.window.start} to ${s.scope.window.end}`)
    if (s.scope.dateRanges?.length) bits.push(s.scope.dateRanges.map((r) => `${r.from} to ${r.to}`).join(", "))
    if (s.scope.vehicleClassIds?.length) bits.push(s.scope.vehicleClassIds.map((id) => classes.find((c) => c.id === id)?.name ?? "?").join(", "))
    return bits.join(" · ") || "Applies to every trip of its kind"
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...header}>{owner ? <Button onClick={() => setOpen("new")}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add charge</Button> : <p className="text-sm text-muted-foreground">Only the owner can change prices.</p>}</PageHeader>
      <div>
        <SimpleTable
          empty="No extra charges. Night, hill, permit, airport and festival charges you add here are applied to fares automatically."
          columns={[{ title: "Charge" }, { title: "Amount" }, { title: "When" }, { title: "Status" }, ...(owner ? [{ title: "" }] : [])]}
          rows={rows.map((s) => ({
            id: s.id,
            cells: [
              <div key="charge"><div className="font-medium">{s.label}</div><div className="text-xs text-muted-foreground">{KIND_LABEL[s.kind]}</div></div>,
              s.amountPaise !== null ? formatPaise(s.amountPaise) : `${bpsToPercentText(s.bps)}%`,
              <span key="when" className="text-muted-foreground">{describe(s)}</span>,
              s.active ? <Badge key="s" variant="live">In use</Badge> : <Badge key="s" variant="secondary">Off</Badge>,
              ...(owner ? [<DataTableRowActions key="actions" label={`Actions for ${s.label}`} actions={[{ label: "Edit", onClick: () => setOpen(s) }, { label: "Status", value: s.active ? "on" : "off", options: [{ value: "on", label: "In use" }, { value: "off", label: "Off" }], onSelect: (v) => run(() => setSurchargeActive(s.id, v === "on"), { success: v === "on" ? "Switched on." : "Switched off." }) }, { label: "Delete", destructive: true, confirm: { title: `Delete ${s.label}?` }, onClick: () => run(() => deleteSurcharge(s.id), { success: "Charge deleted." }) }]} />] : []),
            ],
          }))}
        />
      </div>
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editing ? "Edit charge" : "Add charge"}</SheetTitle>
            <SheetDescription>Added to the fare when the trip matches. You always see it as its own line.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">{open ? <ChargeFormView key={editing?.id ?? "new"} id={editing?.id ?? null} classes={classes} initial={editing ? fromCharge(editing) : blankCharge} onDone={() => setOpen(null)} /> : null}</div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

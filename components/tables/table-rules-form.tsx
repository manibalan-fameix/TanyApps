"use client"

import { SwitchRow } from "@/components/admin/switch-row"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { durationLabel } from "@/lib/experts/settings"
import { saveTableRules } from "@/lib/restaurant/admin-actions"
import { guestsLabel } from "@/lib/tables/plan"
import { TABLE_SLOT_STEPS, type TableRules } from "@/lib/tables/settings"
import { toast } from "@/lib/toast"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/** How guests book tables. Saved together. */
export function TableRulesForm({ initial, disabled }: { initial: TableRules; disabled: boolean }) {
  const [v, setV] = useState(initial)
  const [pending, start] = useTransition()
  const pick = (key: "sittingMinutes" | "slotMinutes" | "noticeMinutes" | "daysAhead" | "maxGuests", label: string, choices: readonly number[], name: (n: number) => string, help: string) => {
    // A value saved another way still shows as itself.
    const items = [...new Set([...choices, v[key]])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: name(n) }))
    return (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Select items={items} value={String(v[key])} disabled={disabled} onValueChange={(to) => setV({ ...v, [key]: Number(to) } as TableRules)}>
          <SelectTrigger className="w-full" aria-label={label}><SelectValue /></SelectTrigger>
          <SelectContent>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
        </Select>
        <FieldDescription>{help}</FieldDescription>
      </Field>
    )
  }
  const tick = (key: "enabled" | "showFree" | "autoConfirm" | "keepLarge", label: string, help: string) => (
    <SwitchRow id={`tr-${key}`} label={label} hint={help} checked={v[key]} disabled={disabled} onChange={(on) => setV({ ...v, [key]: on })} />
  )
  return (
    <FieldGroup>
      {tick("enabled", "Take table bookings on my site", "Off: your Book table page asks guests to call.")}
      {tick("showFree", "Show guests how many tables are free now", "Shown on your site while you are open. Turn this off unless your staff mark walk-in guests on Live tables, or the number will be wrong.")}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {pick("sittingMinutes", "Keep each table for", [60, 75, 90, 120, 150, 180], durationLabel, "After this the table is offered again.")}
        {pick("slotMinutes", "Booking times", TABLE_SLOT_STEPS, (n) => `Every ${durationLabel(n)}`, "How often a booking can start.")}
        {pick("noticeMinutes", "Notice you need", [0, 15, 30, 60, 120, 240, 1440], (n) => (n === 0 ? "None" : n === 1440 ? "1 day" : durationLabel(n)), "The soonest someone can book from now.")}
        {pick("daysAhead", "How far ahead", [1, 3, 7, 14, 30, 60], days, "The last day guests can pick.")}
        {pick("maxGuests", "Largest group", [4, 6, 8, 10, 12, 15, 20, 30], guestsLabel, "Larger groups are asked to call.")}
      </div>
      {tick("autoConfirm", "Confirm bookings automatically", "When this is off, each booking waits for you to confirm it. The table is held either way.")}
      {tick("keepLarge", "Keep large tables for large groups", "Two guests are not offered a table for eight.")}
      <Button
        type="button"
        className="w-fit"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const res = await saveTableRules(v)
            if (res.ok) toast.success("Booking rules saved.")
            else toast.error(res.error)
          })
        }
      ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
        {pending ? "Saving..." : "Save rules"}
      </Button>
    </FieldGroup>
  )
}

"use client"

import { SwitchRow } from "@/components/admin/switch-row"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { saveRules } from "@/lib/experts/actions"
import { type BookingRules, SLOT_STEPS, durationLabel } from "@/lib/experts/settings"
import { toast } from "@/lib/toast"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const NOTICE = [0, 1, 2, 4, 6, 12, 24, 48, 72]
const AHEAD = [7, 14, 30, 45, 60, 90]
const TRAVEL = [0, 15, 30, 45, 60, 90, 120]

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/** When customers can book: how often a visit can start, the travel gap, the notice needed and how far ahead. */
export function BookingRulesForm({ initial, disabled }: { initial: BookingRules; disabled: boolean }) {
  const [v, setV] = useState(initial)
  const [pending, start] = useTransition()
  const pick = (key: "slotMinutes" | "travelMinutes" | "noticeHours" | "daysAhead", label: string, choices: readonly number[], name: (n: number) => string, help: string) => {
    // A value saved another way still shows as itself.
    const items = [...new Set([...choices, v[key]])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: name(n) }))
    return (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Select items={items} value={String(v[key])} disabled={disabled} onValueChange={(to) => setV({ ...v, [key]: Number(to) } as BookingRules)}>
          <SelectTrigger className="w-full" aria-label={label}><SelectValue /></SelectTrigger>
          <SelectContent>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
        </Select>
        <FieldDescription>{help}</FieldDescription>
      </Field>
    )
  }
  return (
    <FieldGroup>
      <div className="grid gap-5 sm:grid-cols-2">
        {pick("travelMinutes", "Travel time after each visit", TRAVEL, (n) => (n ? durationLabel(n) : "None"), "Kept free so you can reach the next customer.")}
        {pick("slotMinutes", "Start times", SLOT_STEPS, (n) => `Every ${durationLabel(n)}`, "How often a visit can start.")}
        {pick("noticeHours", "Notice you need", NOTICE, (n) => (n === 0 ? "None" : n < 24 ? durationLabel(n * 60) : days(n / 24)), "The soonest someone can book from now.")}
        {pick("daysAhead", "How far ahead", AHEAD, days, "The last day customers can pick.")}
      </div>
      <SwitchRow id="br-auto" label="Confirm bookings automatically" hint="When this is off, each booking waits for you to confirm it. The time is held for the customer either way." checked={v.autoConfirm} disabled={disabled} onChange={(autoConfirm) => setV({ ...v, autoConfirm })} />
      <Button
        type="button"
        className="w-fit"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const res = await saveRules(v)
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

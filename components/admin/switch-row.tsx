"use client"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

/** One on-off setting: what it does on the left, the switch on the right. Every on-off setting in the backend uses this row. */
export function SwitchRow({ id, label, hint, checked, disabled, onChange, className }: { id: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; className?: string }) {
  return (
    <Field orientation="horizontal" className={cn("items-start justify-between gap-4", className)}>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {hint ? <FieldDescription>{hint}</FieldDescription> : null}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(Boolean(on))} />
    </Field>
  )
}

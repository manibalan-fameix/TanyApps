"use client"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { InfoTip } from "@/components/admin/info-tip"
import { cn } from "@/lib/utils"

/** One on-off setting: what it does on the left, the switch on the right. Every on-off setting in the backend uses this row. */
export function SwitchRow({ id, label, hint, tip, checked, disabled, onChange, className }: { id: string; label: string; hint?: string; /** Help shown behind an "i" beside the label instead of under it. */ tip?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; className?: string }) {
  return (
    <Field orientation="horizontal" className={cn("items-start justify-between gap-4", className)}>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <div className="flex items-center gap-1.5">
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          {tip ? <InfoTip label={label}>{tip}</InfoTip> : null}
        </div>
        {hint ? <FieldDescription>{hint}</FieldDescription> : null}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(Boolean(on))} />
    </Field>
  )
}

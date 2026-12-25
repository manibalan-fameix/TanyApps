"use client"

import { Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

/** The one search box of the backend: at the left of a table's toolbar, above a list, and on the Settings home. */
export function DataTableSearch({ value, onChange, placeholder, label, className }: { value: string; onChange: (value: string) => void; placeholder: string; /** Read out instead of the placeholder. */ label?: string; className?: string }) {
  return (
    <InputGroup className={cn("h-8 w-full border-border bg-background sm:w-60", className)}>
      <InputGroupAddon>
        <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
      </InputGroupAddon>
      <InputGroupInput type="search" aria-label={label ?? placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </InputGroup>
  )
}

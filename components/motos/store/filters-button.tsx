"use client"

import { FilterHorizontalIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"

/** Opens the filter sheet on a phone; on wider screens the filters sit beside the cars, so the button hides. */
export function FiltersButton({ active }: { active: number }) {
  const { toggleSidebar } = useSidebar()
  return (
    <Button type="button" variant="outline" className="rounded-full md:hidden" onClick={toggleSidebar}>
      <HugeiconsIcon icon={FilterHorizontalIcon} strokeWidth={2} data-icon="inline-start" />
      Filters{active ? ` (${active})` : ""}
    </Button>
  )
}

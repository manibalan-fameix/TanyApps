"use client"

import { useTransition } from "react"
import { toast } from "@/lib/toast"

import { setMenuItemAvailable } from "@/app/(admin)/(shell)/menu/actions"
import { Button } from "@/components/ui/button"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export function AvailabilityToggle({ id, available }: { id: string; available: boolean }) {
  const [pending, start] = useTransition()
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setMenuItemAvailable(id, !available)
          if (!res.ok) toast.error(res.error)
        })
      }
    ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
      {available ? "Mark sold out" : "Mark available"}
    </Button>
  )
}

"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { setUpdateAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { toast } from "@/lib/toast"
import type { UpdateKey } from "@/lib/whatsapp/updates"

/** The "..." menu on one order message: whether it is sent. */
export function UpdateActions({ update, label, on, disabled }: { update: UpdateKey; label: string; on: boolean; disabled: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <DataTableRowActions
      label={`Actions for ${label}`}
      actions={[
        {
          label: "Send this update",
          disabled: disabled || pending,
          value: on ? "on" : "off",
          options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
          onSelect: (value) =>
            start(async () => {
              const result = await setUpdateAction(update, value === "on")
              if (!result.ok) toast.error(result.error)
              router.refresh()
            }),
        },
      ]}
    />
  )
}

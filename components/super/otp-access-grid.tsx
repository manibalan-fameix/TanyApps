"use client"

import { useRouter } from "next/navigation"
import { useMemo, useTransition } from "react"

import { changeOtpAccess } from "@/app/(super)/super/otp-access/actions"
import { type ColDef, type CustomCellRendererProps, DataGrid, optionsFilter } from "@/components/data-table/data-grid"
import { type RowAction, rowActionsColumn } from "@/components/data-table/data-table-row-actions"
import { Badge } from "@/components/ui/badge"
import { fmtDateTime, label } from "@/lib/super/format"
import type { OtpAccessRow } from "@/lib/super/otp-access"
import { toast } from "@/lib/toast"

const dash = ({ value }: { value?: unknown }) => (value ? String(value) : "—")
const options = (list: string[]) => optionsFilter({ options: list }) as unknown as Partial<ColDef<OtpAccessRow>>

function AccessBadge({ value }: CustomCellRendererProps) {
  return <Badge variant={value === "blocked" ? "destructive" : "secondary"}>{label(String(value))}</Badge>
}

function RoleBadge({ value }: CustomCellRendererProps) {
  return <Badge variant="outline">{label(String(value))}</Badge>
}

export function OtpAccessGrid({ rows, ready }: { rows: OtpAccessRow[]; ready: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const columns = useMemo<ColDef<OtpAccessRow>[]>(() => {
    const change = (row: OtpAccessRow, access: "allowed" | "blocked") =>
      start(async () => {
        try {
          const result = await changeOtpAccess(row.phone, access)
          if (!result.ok) return void toast.error(result.error)
          toast.success(access === "blocked" ? `WhatsApp codes stopped for ${row.phone}.` : `${row.phone} can get WhatsApp codes again.`)
          router.refresh()
        } catch {
          toast.error("Could not save that. Please try again.")
        }
      })
    const actions = (row: OtpAccessRow): (RowAction | null)[] => [
      row.businessId ? { label: "View business", onClick: () => router.push(`/super/businesses/${row.businessId}`) } : null,
      row.access === "blocked" ? { label: "Allow codes", disabled: pending || !ready, onClick: () => change(row, "allowed") } : null,
      row.access === "allowed"
        ? {
            label: "Block codes",
            destructive: true,
            disabled: pending || !ready,
            confirm: {
              title: `Stop WhatsApp codes for ${row.phone}?`,
              description: "They will not be able to sign in with this number, confirm it or connect a shop computer. Someone already signed in stays signed in, and Google or email sign-in still works. You can allow it again at any time.",
            },
            onClick: () => change(row, "blocked"),
          }
        : null,
    ]
    return [
      { field: "name", headerName: "Name", minWidth: 160, flex: 1, valueFormatter: dash },
      { field: "phone", headerName: "Phone", width: 160 },
      { field: "business", headerName: "Business", minWidth: 200, flex: 1.5, valueFormatter: dash },
      { field: "role", headerName: "Role", width: 140, cellRenderer: RoleBadge, ...options(["owner", "staff", "no business"]) },
      { field: "access", headerName: "WhatsApp codes", width: 160, cellRenderer: AccessBadge, ...options(["allowed", "blocked"]) },
      { field: "blockedBy", headerName: "Blocked by", minWidth: 180, flex: 1, valueFormatter: dash },
      { field: "blockedAt", headerName: "Blocked on", width: 170, valueFormatter: ({ value }: { value?: string }) => (value ? fmtDateTime(value) : "—") },
      rowActionsColumn<OtpAccessRow>((row) => ({ label: `Actions for ${row.phone}`, actions: actions(row) })),
    ]
  }, [pending, ready, router])
  return <DataGrid<OtpAccessRow> rows={rows} columns={columns} searchPlaceholder="Search vendors" noMatches="No vendors match." />
}

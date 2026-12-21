"use client"

import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { type ColDef, type CustomCellRendererProps, DataGrid, type ValueFormatterParams, optionsFilter } from "@/components/data-table/data-grid"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { BookingSheet, type EditableBooking } from "@/components/tables/booking-sheet"
import { Badge } from "@/components/ui/badge"
import { dateLabel, timeLabel } from "@/lib/experts/slots"
import { setTableBookingStatus } from "@/lib/tables/actions"
import { TABLE_STATUSES, TABLE_STATUS_LABEL, type TableStatus, staffStatuses } from "@/lib/tables/status"
import { toast } from "@/lib/toast"

export type TableBookingRow = EditableBooking & { /** When the table is wanted, as an ISO time. */ when: string; code: string; tableText: string; status: TableStatus }

type Ctx = { edit: (row: TableBookingRow) => void; setStatus: (id: string, status: string) => void }

const BADGE: Record<TableStatus, "default" | "live" | "secondary" | "destructive"> = { new: "default", confirmed: "live", seated: "live", completed: "secondary", no_show: "destructive", declined: "destructive", cancelled: "destructive" }

export function TableBookingsGrid({ rows }: { rows: TableBookingRow[] }) {
  const router = useRouter()
  const [editing, setEditing] = useState<TableBookingRow | null>(null)
  const [, start] = useTransition()
  const context = useMemo<Ctx>(
    () => ({
      edit: setEditing,
      setStatus: (id, status) =>
        start(async () => {
          const res = await setTableBookingStatus(id, status)
          if (res.ok) router.refresh()
          else toast.error(res.error)
        }),
    }),
    [router],
  )
  const columns = useMemo<ColDef<TableBookingRow>[]>(
    () => [
      {
        field: "name",
        headerName: "Guest",
        width: 200,
        cellRenderer: ({ data }: CustomCellRendererProps<TableBookingRow>) =>
          data ? (
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-medium">{data.name}</span>
              {data.phone ? <a href={`tel:${data.phone}`} className="text-xs text-muted-foreground underline">{data.phone}</a> : null}
            </div>
          ) : null,
      },
      { field: "when", headerName: "Table for", width: 190, valueFormatter: (p: ValueFormatterParams) => `${dateLabel(new Date(p.value))}, ${timeLabel(new Date(p.value))}` },
      { field: "tableText", headerName: "Table", width: 150, valueFormatter: (p: ValueFormatterParams) => p.value || "No table yet" },
      { field: "guests", headerName: "Guests", width: 100 },
      { field: "code", headerName: "Code", width: 110, cellClass: "font-mono", valueFormatter: (p: ValueFormatterParams) => p.value || "—" },
      { field: "note", headerName: "Note", minWidth: 160, flex: 1, cellClass: "text-muted-foreground" },
      {
        field: "status",
        headerName: "Status",
        width: 160,
        cellRenderer: ({ data }: CustomCellRendererProps<TableBookingRow>) => (data ? <Badge variant={BADGE[data.status]}>{TABLE_STATUS_LABEL[data.status]}</Badge> : null),
        ...(optionsFilter({ options: [...TABLE_STATUSES], labels: TABLE_STATUS_LABEL }) as Partial<ColDef<TableBookingRow>>),
      },
      {
        colId: "actions",
        headerName: "",
        width: 80,
        sortable: false,
        filter: false,
        pinned: "right",
        cellRenderer: ({ data, context: ctx }: CustomCellRendererProps<TableBookingRow, unknown, Ctx>) =>
          data ? (
            <DataTableRowActions
              label="Booking actions"
              actions={[
                { label: data.code ? "Edit" : "Give a table", onClick: () => ctx.edit(data) },
                { label: "Status", value: data.status, options: staffStatuses(Boolean(data.code)).map((s) => ({ value: s, label: TABLE_STATUS_LABEL[s] })), onSelect: (s) => ctx.setStatus(data.id, s) },
              ]}
            />
          ) : null,
      },
    ],
    [],
  )
  return (
    <>
      <DataGrid<TableBookingRow> rows={rows} columns={columns} searchPlaceholder="Search bookings…" noMatches="No bookings match your filters." context={context} />
      <BookingSheet booking={editing} onClose={() => setEditing(null)} />
    </>
  )
}

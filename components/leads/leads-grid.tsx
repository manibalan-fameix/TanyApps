"use client"

import { Call02Icon, WhatsappIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { setLeadStatus } from "@/app/(admin)/(shell)/leads/actions"
import { PanelSection, SidePanel } from "@/components/admin/side-panel"
import { ToggleChip } from "@/components/app/toggle-chip"
import { type ColDef, type CustomCellRendererProps, DataGrid, type ValueFormatterParams, optionsFilter } from "@/components/data-table/data-grid"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { PopupFooter } from "@/components/restaurant/popup"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { LEAD_SOURCE_LABEL, LEAD_STAGES, LEAD_STATUS_LABEL, type LeadSource, type LeadStatus } from "@/lib/leads/labels"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"

export type LeadRow = {
  id: string
  name: string
  /** Null when the stored number cannot be read. */
  phone: string | null
  carId: string
  car: string
  /** What the buyer asked, when they wrote something. */
  message: string | null
  source: LeadSource
  status: LeadStatus
  preferredAt: string | null
  createdAt: string
}

const dateTimeFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })
const when = (iso: string) => dateTimeFmt.format(new Date(iso))
const STATUSES = LEAD_STAGES.map((value) => ({ value, label: LEAD_STATUS_LABEL[value] }))

type Ctx = { setStatus: (id: string, status: string) => void; message: (lead: LeadRow) => string }

export function LeadsGrid({ rows, shop, openLead }: { rows: LeadRow[]; shop: string; openLead?: string }) {
  const router = useRouter()
  const [saving, start] = useTransition()
  const [openId, setOpenId] = useState<string | null>(openLead ?? null)
  const picked = rows.find((r) => r.id === openId)

  const ctx = useMemo<Ctx>(
    () => ({
      setStatus: (id, status) =>
        start(async () => {
          const res = await setLeadStatus(id, status)
          if (res.ok) router.refresh()
          else toast.error(res.error)
        }),
      message: (lead) => whatsappLink(lead.phone ?? "", `Hi ${lead.name}, this is ${shop}. Thank you for your interest in the ${lead.car}.`),
    }),
    [router, shop],
  )

  const columns = useMemo<ColDef<LeadRow>[]>(
    () => [
      { field: "name", headerName: "Customer", width: 190, cellClass: "font-medium" },
      {
        field: "phone",
        headerName: "Phone",
        width: 250,
        phone: "line",
        cellRenderer: ({ data, context }: CustomCellRendererProps<LeadRow, unknown, Ctx>) =>
          data?.phone ? (
            <div className="flex items-center gap-2">
              <a href={`tel:${data.phone}`} aria-label={`Call ${data.name}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                <HugeiconsIcon icon={Call02Icon} strokeWidth={2} />
                {data.phone}
              </a>
              <a href={context.message(data)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${data.name}`} className={cn(buttonVariants({ variant: "outline", size: "icon-sm" }))}>
                <HugeiconsIcon icon={WhatsappIcon} strokeWidth={2} />
              </a>
            </div>
          ) : (
            <span className="text-muted-foreground">Number not available</span>
          ),
      },
      {
        field: "car",
        headerName: "Car",
        minWidth: 180,
        flex: 1,
        phone: "line",
        cellRenderer: ({ data }: CustomCellRendererProps<LeadRow>) =>
          data ? (
            <div className="grid max-w-80 min-w-0">
              <span className="truncate">{data.car}</span>
              {data.message ? <span className="truncate text-xs text-muted-foreground">{data.message}</span> : null}
            </div>
          ) : null,
      },
      { field: "source", headerName: "Type", width: 140, valueFormatter: (p: ValueFormatterParams) => LEAD_SOURCE_LABEL[p.value as LeadSource], ...optionsFilter({ options: Object.keys(LEAD_SOURCE_LABEL), labels: LEAD_SOURCE_LABEL }) },
      {
        field: "status",
        headerName: "Status",
        width: 120,
        phone: "end",
        cellRenderer: ({ data }: CustomCellRendererProps<LeadRow>) => (data ? <LeadStatusBadge status={data.status} /> : null),
        ...optionsFilter({ options: LEAD_STAGES, labels: LEAD_STATUS_LABEL }),
      },
      { field: "createdAt", headerName: "Received", width: 160, valueFormatter: (p: ValueFormatterParams) => when(p.value) },
      {
        colId: "actions",
        headerName: "",
        width: 56,
        sortable: false,
        filter: false,
        pinned: "right",
        cellRenderer: ({ data, context }: CustomCellRendererProps<LeadRow, unknown, Ctx>) =>
          data ? (
            <DataTableRowActions
              label="Lead actions"
              actions={[
                { label: "View", onClick: () => setOpenId(data.id) },
                { label: "Status", value: data.status, options: STATUSES, onSelect: (v) => context.setStatus(data.id, v) },
              ]}
            />
          ) : null,
      },
    ],
    [],
  )

  return (
    <>
      <DataGrid<LeadRow> rows={rows} columns={columns} searchPlaceholder="Search leads..." noMatches="No leads match your filters." context={ctx} />
      <SidePanel open={picked !== undefined} onOpenChange={(open) => { if (!open) setOpenId(null) }} title={picked?.name} description={picked ? `${LEAD_SOURCE_LABEL[picked.source]} · ${when(picked.createdAt)}` : undefined}>
        {picked ? (
          <>
            <PanelSection title="Status">
              <div className="flex flex-wrap gap-2">
                {STATUSES.map((s) => (
                  <ToggleChip key={s.value} on={picked.status === s.value} disabled={saving} onClick={() => { if (picked.status !== s.value) ctx.setStatus(picked.id, s.value) }}>
                    {s.label}
                  </ToggleChip>
                ))}
              </div>
            </PanelSection>
            {picked.message ? (
              <PanelSection title="Question">
                <p className="text-sm wrap-anywhere whitespace-pre-line">{picked.message}</p>
              </PanelSection>
            ) : null}
            <PanelSection title="Phone">
              <p className="text-sm">{picked.phone ?? "Number not available"}</p>
            </PanelSection>
            <PanelSection title="Car">
              <Link href={`/cars/${picked.carId}`} className="w-fit text-sm font-medium underline">{picked.car}</Link>
              {picked.preferredAt ? <p className="text-sm text-muted-foreground">Would like to come on {when(picked.preferredAt)}</p> : null}
            </PanelSection>
            {picked.phone ? (
              <PopupFooter>
                <a href={ctx.message(picked)} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }))}>
                  <HugeiconsIcon icon={WhatsappIcon} strokeWidth={2} />
                  WhatsApp
                </a>
                <a href={`tel:${picked.phone}`} className={cn(buttonVariants())}>
                  <HugeiconsIcon icon={Call02Icon} strokeWidth={2} />
                  Call
                </a>
              </PopupFooter>
            ) : null}
          </>
        ) : null}
      </SidePanel>
    </>
  )
}

/** New is waiting for the dealer to act; every other status is a plain fact. */
export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return <Badge variant={status === "new" ? "default" : "secondary"}>{LEAD_STATUS_LABEL[status]}</Badge>
}

"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import { DataTableRowActions, rowActionsColumn } from "@/components/data-table/data-table-row-actions"
import { type ColDef, type CustomCellRendererProps, DataGrid, type ValueFormatterParams, optionsFilter } from "@/components/data-table/data-grid"
import { PanelSection, SidePanel } from "@/components/admin/side-panel"
import { PopupFooter } from "@/components/restaurant/popup"
import { QuickShareSheet } from "@/components/share/quick-share"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ShareTarget } from "@/lib/share/actions"
import { type OrderRow, moveMessage, orderActions } from "@/components/restaurant/order-row-actions"
import { OrderStatusBadge } from "@/components/restaurant/order-status-badge"
import {
  deleteCoupon,
  setCouponActive,
  setEnquiryHandled,
  setOrderStatus,
  setReviewStatus,
} from "@/lib/restaurant/admin-actions"
import { ORDER_STATUSES, type WorkKind, statusLabel } from "@/lib/restaurant/orders"
import { Tick02Icon, ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const inr = new Intl.NumberFormat("en-IN")
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" })
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
const visitTimeFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })
const rupees = (n: number) => `₹${inr.format(n)}`
const dash = (p: ValueFormatterParams) => p.value || "—"

type Result = { ok: true } | { ok: false; error: string }
type Ctx = { run: (fn: () => Promise<Result>, success?: string) => void }

/** Runs a row action, then refreshes. */
function useRunner() {
  const router = useRouter()
  const [, start] = useTransition()
  return useMemo<Ctx>(
    () => ({
      run: (fn, success) => {
        start(async () => {
          const res = await fn()
          if (res.ok) {
            if (success) toast.success(success)
            router.refresh()
          } else toast.error(res.error)
        })
      },
    }),
    [router],
  )
}

const actionsCol = <T,>(renderer: (p: CustomCellRendererProps<T, unknown, Ctx>) => React.ReactNode, width = 200): ColDef<T> => ({
  colId: "actions",
  headerName: "",
  cellRenderer: renderer,
  width,
  sortable: false,
  filter: false,
  pinned: "right",
})

// ---------- orders ----------

/** The business's orders. A shop says customer and packing where a restaurant says guest and preparing; a professional has bookings, each with its time. */
export function OrdersGrid({ rows, work = false }: { rows: OrderRow[]; work?: WorkKind }) {
  const visits = work === "visit"
  // Work done online has no time slot.
  const timed = visits && rows.some((r) => r.fulfilmentKey === "visit")
  const router = useRouter()
  const ctx = useRunner()
  const columns = useMemo<ColDef<OrderRow>[]>(() => {
    const status: ColDef<OrderRow> = {
      field: "status",
      headerName: "Status",
      width: 150,
      cellRenderer: ({ data }: CustomCellRendererProps<OrderRow>) =>
        data ? <OrderStatusBadge status={data.status} work={work} /> : null,
      ...(optionsFilter({ options: [...ORDER_STATUSES], labels: Object.fromEntries(ORDER_STATUSES.map((x) => [x, statusLabel(x, work)])) }) as Partial<ColDef<OrderRow>>),
    }
    return [
      { field: "code", headerName: visits ? "Booking" : "Order", width: 110, cellRenderer: ({ data }: CustomCellRendererProps<OrderRow>) => (data ? <Link href={`/orders?order=${data.id}`} scroll={false} className="font-medium underline">{data.code}</Link> : null) },
      {
        field: "customer",
        headerName: work ? "Customer" : "Guest",
        minWidth: 170,
        flex: 1,
        cellRenderer: ({ data }: CustomCellRendererProps<OrderRow>) =>
          data ? (
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-medium">{data.customer}</span>
              <span className="text-xs text-muted-foreground">{data.phone}</span>
            </div>
          ) : null,
      },
      ...(timed ? [{ field: "startsAt", headerName: "When", width: 170, valueFormatter: (p: ValueFormatterParams) => (p.value ? visitTimeFmt.format(new Date(p.value)) : "—") } as ColDef<OrderRow>] : []),
      // With a time column the table is wide, so the status comes before the long list of services and is never cut off.
      ...(timed ? [status] : []),
      { field: "summary", headerName: visits ? "Services" : "Items", minWidth: 120, flex: 1, cellClass: "text-muted-foreground" },
   ...(visits ? [] : [{ field: "fulfilment", headerName: "Type", width: 110, ...(optionsFilter({ options: ["Delivery", "Pickup", "Dine in"] }) as Partial<ColDef<OrderRow>>) } as ColDef<OrderRow>]),
      { field: "total", headerName: "Total", width: 90, filter: "number", cellRenderer: ({ data }: CustomCellRendererProps<OrderRow>) => <span className="font-medium">{data ? rupees(data.total) : ""}</span> },
      ...(timed ? [] : [status]),
      { field: "createdAt", headerName: visits ? "Booked on" : "Placed", width: 150, valueFormatter: (p: ValueFormatterParams) => dateTimeFmt.format(new Date(p.value)) },
      actionsCol<OrderRow>(({ data, context }) =>
        data ? (
          <DataTableRowActions label={`Actions for ${visits ? "booking" : "order"} ${data.code}`} actions={orderActions(data, work, () => router.push(`/orders?order=${data.id}`, { scroll: false }), (to, cash) => context.run(() => setOrderStatus(data.id, to, cash), moveMessage(data, to, work, cash)))} />
        ) : null, 56),
    ]
  }, [router, work, visits, timed])
  return (
    <DataGrid<OrderRow>
      rows={rows}
      columns={columns}
      context={ctx}
      tabs={[
        { key: "all", label: "All" },
        { key: "pending_payment", label: "Unpaid" },
        { key: "new", label: "New" },
        { key: "preparing", label: statusLabel("preparing", work) },
        { key: "completed", label: "Completed" },
        { key: "cancelled", label: "Cancelled" },
      ]}
      searchPlaceholder={visits ? "Search bookings…" : "Search orders…"}
      noMatches={visits ? "No bookings match your filters." : "No orders match your filters."}
    />
  )
}

// ---------- customers ----------

export type CustomerRow = { id: string; name: string; phone: string; orders: number; spent: number; lastOrderAt: string }

export function CustomersGrid({ rows, visits = false, people = "Guests" }: { rows: CustomerRow[]; visits?: boolean; people?: "Guests" | "Customers" }) {
  const router = useRouter()
  const columns = useMemo<ColDef<CustomerRow>[]>(
    () => [
      {
        field: "name",
        headerName: people.slice(0, -1),
        minWidth: 240,
        flex: 1,
        cellRenderer: ({ data }: CustomCellRendererProps<CustomerRow>) =>
          data ? (
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-medium">{data.name}</span>
              <span className="text-xs text-muted-foreground">{data.phone}</span>
            </div>
          ) : null,
      },
      { field: "orders", headerName: visits ? "Bookings" : "Orders", width: 130, filter: "number" },
      { field: "spent", headerName: "Spent", width: 150, filter: "number", cellRenderer: ({ data }: CustomCellRendererProps<CustomerRow>) => <span className="font-medium">{data ? rupees(data.spent) : ""}</span> },
      { field: "lastOrderAt", headerName: visits ? "Last booking" : "Last order", width: 170, valueFormatter: (p: ValueFormatterParams) => dateFmt.format(new Date(p.value)) },
      rowActionsColumn<CustomerRow>((c) => ({ label: `Actions for ${c.name}`, actions: [{ label: "View", onClick: () => router.push(`/customers/${encodeURIComponent(c.id)}`) }] })),
    ],
    [router, visits, people],
  )
  return (
    <DataGrid<CustomerRow>
      rows={rows}
      columns={columns}
      searchPlaceholder={`Search ${people.toLowerCase()}…`}
      noMatches={`No ${people.toLowerCase()} match your search.`}
    />
  )
}

// ---------- coupons ----------

export type CouponRow = { id: string; code: string; offer: string; minOrder: number; used: number; expires: string | null; status: "active" | "paused" | "expired" }

export function CouponsGrid({ rows, owner }: { rows: CouponRow[]; owner: boolean }) {
  const ctx = useRunner()
  const [sharing, setSharing] = useState<ShareTarget | null>(null)
  const columns = useMemo<ColDef<CouponRow>[]>(
    () => [
      { field: "code", headerName: "Code", width: 170, cellRenderer: ({ data }: CustomCellRendererProps<CouponRow>) => <span className="font-mono font-semibold">{data?.code}</span> },
      { field: "offer", headerName: "Offer", minWidth: 220, flex: 1 },
      { field: "minOrder", headerName: "Min order", width: 150, filter: "number", valueFormatter: (p: ValueFormatterParams) => (p.value ? rupees(p.value) : "—") },
      { field: "used", headerName: "Used", width: 110, filter: "number" },
      { field: "expires", headerName: "Valid until", width: 160, valueFormatter: (p: ValueFormatterParams) => (p.value ? dateFmt.format(new Date(p.value)) : "No expiry") },
      {
        field: "status",
        headerName: "Status",
        width: 130,
        cellRenderer: ({ data }: CustomCellRendererProps<CouponRow>) => (data ? <Badge variant={data.status === "active" ? "live" : "secondary"} className="capitalize">{data.status}</Badge> : null),
        ...(optionsFilter({ options: ["active", "paused", "expired"] }) as Partial<ColDef<CouponRow>>),
      },
      actionsCol<CouponRow>(({ data, context }) =>
        data ? (
          <DataTableRowActions
            label={`Actions for ${data.code}`}
            actions={[
              data.status === "active" && { label: "Share", onClick: () => setSharing({ type: "coupon", code: data.code }) },
              owner && data.status !== "expired" && { label: "Status", value: data.status, options: [{ value: "active", label: "Active" }, { value: "paused", label: "Paused" }], onSelect: (v) => context.run(() => setCouponActive(data.id, v === "active")) },
              owner && { label: "Delete", destructive: true, confirm: { title: `Delete ${data.code}?` }, onClick: () => context.run(() => deleteCoupon(data.id), "Coupon deleted.") },
            ]}
          />
        ) : null, 210),
    ],
    [owner],
  )
  return (
    <>
    <QuickShareSheet target={sharing} onClose={() => setSharing(null)} />
    <DataGrid<CouponRow>
      rows={rows}
      columns={columns}
      tabs={[{ key: "all", label: "All" }, { key: "active", label: "Active" }, { key: "paused", label: "Paused" }, { key: "expired", label: "Expired" }]}
      searchPlaceholder="Search coupons…"
      noMatches="No coupons match your filters."
      context={ctx}
    />
    </>
  )
}

// ---------- reviews ----------

export type ReviewRow = { id: string; name: string; rating: number; comment: string; media: { type: "image" | "video"; url: string }[]; status: "pending" | "approved" | "hidden"; createdAt: string }
const REVIEW_LABEL = { pending: "Waiting", approved: "Showing", hidden: "Hidden" }

export function ReviewsGrid({ rows, people = "Guests" }: { rows: ReviewRow[]; people?: "Guests" | "Customers" }) {
  const ctx = useRunner()
  const [openId, setOpenId] = useState<string | null>(null)
  const picked = rows.find((r) => r.id === openId)
  const columns = useMemo<ColDef<ReviewRow>[]>(
    () => [
      { field: "name", headerName: people.slice(0, -1), width: 170, cellClass: "font-medium" },
      { field: "rating", headerName: "Rating", width: 140, filter: "number", cellRenderer: ({ data }: CustomCellRendererProps<ReviewRow>) => <span aria-label={`${data?.rating} out of 5`}>{"★".repeat(data?.rating ?? 0)}</span> },
      { field: "comment", headerName: "Review", minWidth: 260, flex: 1, valueFormatter: dash, cellClass: "text-muted-foreground" },
      {
        headerName: "Photos & video",
        width: 200,
        sortable: false,
        filter: false,
        cellRenderer: ({ data }: CustomCellRendererProps<ReviewRow>) =>
          data?.media?.length ? (
            <span className="flex h-full items-center gap-1">
              {data.media.map((m) => (
                <a key={m.url} href={m.url} target="_blank" rel="noreferrer" aria-label={m.type === "video" ? "Open video" : "Open photo"} className="relative size-10 shrink-0 overflow-hidden rounded-md border bg-muted">
                  {m.type === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.url} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center text-xs font-semibold">▶</span>
                  )}
                </a>
              ))}
            </span>
          ) : null,
      },
      {
        field: "status",
        headerName: "Status",
        width: 130,
        cellRenderer: ({ data }: CustomCellRendererProps<ReviewRow>) => (data ? <Badge variant={data.status === "pending" ? "default" : data.status === "approved" ? "live" : "secondary"}>{REVIEW_LABEL[data.status]}</Badge> : null),
        ...(optionsFilter({ options: ["pending", "approved", "hidden"], labels: REVIEW_LABEL }) as Partial<ColDef<ReviewRow>>),
      },
      { field: "createdAt", headerName: "Date", width: 150, valueFormatter: (p: ValueFormatterParams) => dateFmt.format(new Date(p.value)) },
      actionsCol<ReviewRow>(({ data, context }) =>
        data ? (
          <DataTableRowActions
            label={`Actions for the review by ${data.name}`}
            actions={[
              { label: "View", onClick: () => setOpenId(data.id) },
              { label: "Status", value: data.status, options: [{ value: "approved", label: "Showing" }, { value: "hidden", label: "Hidden" }], onSelect: (v) => context.run(() => setReviewStatus(data.id, v as "approved" | "hidden")) },
            ]}
          />
        ) : null, 190),
    ],
    [],
  )
  return (
    <>
    <DataGrid<ReviewRow>
      rows={rows}
      columns={columns}
      tabs={[{ key: "all", label: "All" }, { key: "pending", label: "Waiting" }, { key: "approved", label: "Showing" }, { key: "hidden", label: "Hidden" }]}
      searchPlaceholder="Search reviews…"
      noMatches="No reviews match your filters."
      context={ctx}
    />
    <SidePanel open={picked !== undefined} onOpenChange={(open) => { if (!open) setOpenId(null) }} title={picked?.name} description={picked ? `${dateFmt.format(new Date(picked.createdAt))} · ${REVIEW_LABEL[picked.status]}` : undefined}>
      {picked ? (
        <>
          <PanelSection title="Review">
            <p aria-label={`${picked.rating} out of 5`}>{"★".repeat(picked.rating)}</p>
            <p className="text-sm wrap-anywhere whitespace-pre-line">{picked.comment || "No comment."}</p>
          </PanelSection>
          {picked.media.length ? (
            <PanelSection title="Photos and video">
              <div className="grid grid-cols-2 gap-3">
                {picked.media.map((m) =>
                  m.type === "image" ? (
                    <a key={m.url} href={m.url} target="_blank" rel="noreferrer" aria-label="Open photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.url} alt="" className="aspect-square w-full rounded-lg border object-cover" />
                    </a>
                  ) : (
                    <video key={m.url} src={m.url} controls preload="metadata" className="aspect-square w-full rounded-lg border bg-muted" />
                  ),
                )}
              </div>
            </PanelSection>
          ) : null}
          <PopupFooter>
            <div className="flex gap-2">
              {picked.status !== "approved" ? <Button onClick={() => ctx.run(() => setReviewStatus(picked.id, "approved"), "Review is showing.")}><HugeiconsIcon icon={ViewIcon} strokeWidth={2} data-icon="inline-start" />Show on my page</Button> : null}
              {picked.status !== "hidden" ? <Button variant="outline" onClick={() => ctx.run(() => setReviewStatus(picked.id, "hidden"), "Review hidden.")}><HugeiconsIcon icon={ViewOffIcon} strokeWidth={2} data-icon="inline-start" />Hide</Button> : null}
            </div>
          </PopupFooter>
        </>
      ) : null}
    </SidePanel>
    </>
  )
}

// ---------- enquiries ----------

export type EnquiryRow = { id: string; name: string; phone: string; message: string; kind: "question" | "product"; status: "new" | "handled"; createdAt: string }

const KIND_LABEL = { product: "Product request", question: "Question" } as const

export function EnquiriesGrid({ rows }: { rows: EnquiryRow[] }) {
  const ctx = useRunner()
  const [openId, setOpenId] = useState<string | null>(null)
  const picked = rows.find((r) => r.id === openId)
  const columns = useMemo<ColDef<EnquiryRow>[]>(
    () => [
      {
        field: "name",
        headerName: "Customer",
        width: 220,
        cellRenderer: ({ data }: CustomCellRendererProps<EnquiryRow>) =>
          data ? (
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-medium">{data.name}</span>
              <a href={`tel:${data.phone}`} className="text-xs text-muted-foreground underline">{data.phone}</a>
            </div>
          ) : null,
      },
      {
        field: "kind",
        headerName: "Type",
        width: 170,
        cellRenderer: ({ data }: CustomCellRendererProps<EnquiryRow>) => (data ? <Badge variant="secondary">{KIND_LABEL[data.kind]}</Badge> : null),
        ...(optionsFilter({ options: ["product", "question"], labels: KIND_LABEL }) as Partial<ColDef<EnquiryRow>>),
      },
      { field: "message", headerName: "Message", minWidth: 300, flex: 1, cellClass: "text-muted-foreground whitespace-pre-line" },
      {
        field: "status",
        headerName: "Status",
        width: 130,
        cellRenderer: ({ data }: CustomCellRendererProps<EnquiryRow>) => (data ? <Badge variant={data.status === "new" ? "default" : "secondary"}>{data.status === "new" ? "New" : "Handled"}</Badge> : null),
        ...(optionsFilter({ options: ["new", "handled"], labels: { new: "New", handled: "Handled" } }) as Partial<ColDef<EnquiryRow>>),
      },
      { field: "createdAt", headerName: "Received", width: 170, valueFormatter: (p: ValueFormatterParams) => dateTimeFmt.format(new Date(p.value)) },
      actionsCol<EnquiryRow>(({ data, context }) =>
        data ? (
          <DataTableRowActions label="Enquiry actions" actions={[{ label: "View", onClick: () => setOpenId(data.id) }, { label: "Status", value: data.status, options: [{ value: "new", label: "New" }, { value: "handled", label: "Handled" }], onSelect: (v) => context.run(() => setEnquiryHandled(data.id, v === "handled")) }]} />
        ) : null, 170),
    ],
    [],
  )
  return (
    <>
    <DataGrid<EnquiryRow>
      rows={rows}
      columns={columns}
      tabs={[{ key: "all", label: "All" }, { key: "new", label: "New" }, { key: "handled", label: "Handled" }]}
      searchPlaceholder="Search messages…"
      noMatches="No messages match your filters."
      context={ctx}
    />
    <SidePanel open={picked !== undefined} onOpenChange={(open) => { if (!open) setOpenId(null) }} title={picked?.name} description={picked ? `${KIND_LABEL[picked.kind]} · ${dateTimeFmt.format(new Date(picked.createdAt))}` : undefined}>
      {picked ? (
        <>
          <PanelSection title="Message">
            <p className="text-sm wrap-anywhere whitespace-pre-line">{picked.message}</p>
          </PanelSection>
          <PanelSection title="Contact">
            <a href={`tel:${picked.phone}`} className="text-sm underline">{picked.phone}</a>
          </PanelSection>
          <PopupFooter>
            <Button variant={picked.status === "new" ? "default" : "outline"} onClick={() => ctx.run(() => setEnquiryHandled(picked.id, picked.status === "new"))}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
              {picked.status === "new" ? "Mark handled" : "Mark as new"}
            </Button>
          </PopupFooter>
        </>
      ) : null}
    </SidePanel>
    </>
  )
}

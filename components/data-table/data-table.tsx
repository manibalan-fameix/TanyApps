"use client"

import { type Cell, flexRender, type Row, type RowData, type Table as TanstackTable } from "@tanstack/react-table"
import { Reorder, useDragControls } from "motion/react"
import { createContext, Fragment, useCallback, useContext, useRef } from "react"

import { usePhone } from "@/components/app/phone"
import { DataTablePagination } from "@/components/data-table/data-table-pagination"
import { RowOpen } from "@/components/data-table/data-table-row-actions"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

declare module "@tanstack/react-table" {
  // Per-column looks that TanStack itself has no setting for.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    minWidth?: number
    headerClassName?: string
    cellClassName?: string
    /** The column's name in words, shown beside its value in the phone list. */
    label?: string
    /** The cell shows the column's own value, so a row without one leaves it out of the phone list. Ready-made cells never say. */
    skipEmpty?: boolean
    /**
     * Where the column goes in the phone list. Left out, it is worked out: the first column is the title, the "..." menu sits at the
     * end, a status sits beside it, and the rest are named values underneath.
     */
    phone?: "title" | "end" | "line" | "detail" | "hidden"
  }
}

/**
 * Our default table, in the style of tablecn (https://www.tablecn.com): a TanStack Table instance rendered with the shadcn Table, plus
 * sortable column headers, a toolbar with column visibility, and pagination (see the data-table-* files beside this one).
 * Build the table with `useReactTable`, then render `<DataTable table={table} toolbar={...} />`.
 *
 * `reorder` turns on drag-to-reorder: rows must be in the order of `values` (no sorting, no filter, one page), and a cell that renders
 * `<DataTableDragHandle />` becomes the grip. Only the grip starts a drag, so buttons and inputs in the row still work.
 */
export type DataTableReorder<TData> = {
  values: TData[]
  onReorder: (next: TData[]) => void
  onDragEnd: () => void
  enabled: boolean
}

type DragApi = { start: (e: React.PointerEvent) => void; enabled: boolean }
const DragCtx = createContext<DragApi | null>(null)

/** The grip that starts a row drag. Renders a disabled grip when reordering is switched off (a search or sort is active). */
export function DataTableDragHandle({ label, children }: { label: string; children: React.ReactNode }) {
  const api = useContext(DragCtx)
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!api?.enabled}
      onPointerDown={(e) => api?.enabled && api.start(e)}
      className="flex size-7 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  )
}

const CONTROLS = "a, button, input, label, select, textarea, [role=button], [role=checkbox], [role=menuitem]"
const OPENABLE = "has-data-row-opens:cursor-pointer"

/** A click anywhere on a row opens its record, when the row's menu has a View or Edit. Links and buttons inside it keep working. */
function useRowOpen() {
  const open = useRef<(() => void) | null>(null)
  const setOpen = useCallback((next: (() => void) | null) => {
    open.current = next
  }, [])
  const onClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as Element
    // Clicks inside a menu or question opened from this row also arrive here, although they are drawn elsewhere on the page.
    if (!e.currentTarget.contains(target) || target.closest(CONTROLS) || window.getSelection()?.toString()) return
    open.current?.()
  }, [])
  return { setOpen, onClick }
}

function OpenableRow({ children, ...props }: React.ComponentProps<typeof TableRow>) {
  const { setOpen, onClick } = useRowOpen()
  return (
    <RowOpen.Provider value={setOpen}>
      <TableRow {...props} className={OPENABLE} onClick={onClick}>
        {children}
      </TableRow>
    </RowOpen.Provider>
  )
}

function ReorderRow<TData>({ row, enabled, onDragEnd }: { row: Row<TData>; enabled: boolean; onDragEnd: () => void }) {
  const controls = useDragControls()
  const { setOpen, onClick } = useRowOpen()
  return (
    <RowOpen.Provider value={setOpen}>
    <DragCtx.Provider value={{ start: (e) => controls.start(e), enabled }}>
      <Reorder.Item
        as="tr"
        value={row.original}
        data-state={row.getIsSelected() ? "selected" : undefined}
        dragListener={false}
        dragControls={controls}
        onDragEnd={onDragEnd}
        onClick={onClick}
        whileDrag={{ boxShadow: "0 8px 24px rgb(0 0 0 / 0.12)", zIndex: 10 }}
        className={cn("border-b bg-card transition-colors last:border-b-0 hover:bg-muted/50", OPENABLE)}
      >
        {row.getVisibleCells().map((cell) => (
          <TableCell key={cell.id} style={{ width: cell.column.getSize() === 150 ? undefined : cell.column.getSize() }}>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </TableCell>
        ))}
      </Reorder.Item>
    </DragCtx.Provider>
    </RowOpen.Provider>
  )
}

/** Which part of a phone row each cell fills. */
function phoneParts<TData>(row: Row<TData>) {
  const parts = { start: [] as Cell<TData, unknown>[], title: null as Cell<TData, unknown> | null, end: [] as Cell<TData, unknown>[], lines: [] as Cell<TData, unknown>[], details: [] as Cell<TData, unknown>[], menu: [] as Cell<TData, unknown>[] }
  for (const cell of row.getVisibleCells()) {
    const { id, columnDef } = cell.column
    const place = columnDef.meta?.phone
    if (place === "hidden" || id === "select") continue
    if (id === "actions") parts.menu.push(cell)
    else if (id === "drag") parts.start.push(cell)
    else if (place === "title" || (!place && !parts.title)) parts.title = cell
    else if (place === "end" || (!place && id === "status")) parts.end.push(cell)
    else if (place === "line") parts.lines.push(cell)
    else parts.details.push(cell)
  }
  return parts
}

/** One record in the phone list. A tap anywhere but a button opens it. */
function PhoneRow<TData>({ row }: { row: Row<TData> }) {
  const p = phoneParts(row)
  const draw = (cell: Cell<TData, unknown>) => <Fragment key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</Fragment>
  const empty = (cell: Cell<TData, unknown>) => Boolean(cell.column.columnDef.meta?.skipEmpty) && [null, undefined, ""].includes(cell.getValue() as string)
  const oneLine = [...p.lines, ...p.details].every(empty)
  return (
    <div className="flex items-center gap-3 px-4 py-3 text-sm">
      {p.start.map(draw)}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className={cn("flex gap-2", oneLine ? "items-center" : "items-start")}>
          <div className="min-w-0 flex-1 font-medium">{p.title ? draw(p.title) : null}</div>
          {p.end.length ? <div className="flex shrink-0 items-center gap-1.5">{p.end.map(draw)}</div> : null}
        </div>
        {p.lines.filter((c) => !empty(c)).map((cell) => <div key={cell.id} className="line-clamp-2 min-w-0 text-muted-foreground [&_*]:max-w-full!">{draw(cell)}</div>)}
        {p.details.some((c) => !empty(c)) ? (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {p.details.filter((c) => !empty(c)).map((cell) => (
              <div key={cell.id} className="flex min-w-0 items-center gap-1.5 has-[dd:empty]:hidden">
                {cell.column.columnDef.meta?.label ? <dt className="shrink-0 text-muted-foreground">{cell.column.columnDef.meta.label}</dt> : null}
                <dd className="min-w-0">{draw(cell)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      {p.menu.map(draw)}
    </div>
  )
}

const PHONE_ITEM = "border-b transition-colors last:border-b-0 has-data-row-opens:active:bg-muted"

function PhoneItem<TData>({ row, testId }: { row: Row<TData>; testId?: string }) {
  const { setOpen, onClick } = useRowOpen()
  return (
    <RowOpen.Provider value={setOpen}>
      <li onClick={onClick} data-testid={testId} className={PHONE_ITEM}>
        <PhoneRow row={row} />
      </li>
    </RowOpen.Provider>
  )
}

function PhoneReorderItem<TData>({ row, enabled, onDragEnd }: { row: Row<TData>; enabled: boolean; onDragEnd: () => void }) {
  const controls = useDragControls()
  const { setOpen, onClick } = useRowOpen()
  return (
    <RowOpen.Provider value={setOpen}>
      <DragCtx.Provider value={{ start: (e) => controls.start(e), enabled }}>
        <Reorder.Item as="li" value={row.original} dragListener={false} dragControls={controls} onDragEnd={onDragEnd} onClick={onClick} className={cn("bg-card", PHONE_ITEM)}>
          <PhoneRow row={row} />
        </Reorder.Item>
      </DragCtx.Provider>
    </RowOpen.Provider>
  )
}

/** The same rows as the table, as a list made for a thumb: nothing to scroll sideways. */
function PhoneList<TData>({ rows, reorder, empty, rowTestId, footer, labels }: { rows: Row<TData>[]; reorder?: DataTableReorder<TData>; empty: React.ReactNode; rowTestId?: (row: TData) => string | undefined; footer?: Record<string, React.ReactNode>; labels: Record<string, string | undefined> }) {
  if (rows.length === 0) return <div className="px-4 py-10 text-center text-sm text-muted-foreground">{empty}</div>
  const totals = Object.entries(footer ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== "")
  return (
    <>
      {reorder ? (
        <Reorder.Group as="ul" axis="y" values={reorder.values} onReorder={reorder.onReorder}>
          {rows.map((row) => <PhoneReorderItem key={row.id} row={row} enabled={reorder.enabled} onDragEnd={reorder.onDragEnd} />)}
        </Reorder.Group>
      ) : (
        <ul>{rows.map((row) => <PhoneItem key={row.id} row={row} testId={rowTestId?.(row.original)} />)}</ul>
      )}
      {totals.length ? (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 border-t bg-muted/50 px-4 py-3 text-sm font-medium">
          {totals.map(([id, value], i) => (
            <div key={id} className="flex gap-1.5">
              {i > 0 && labels[id] ? <dt className="text-muted-foreground">{labels[id]}</dt> : null}
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  )
}

export function DataTable<TData>({
  table,
  toolbar,
  reorder,
  empty = "No results.",
  pagination = true,
  className,
  rowHeight,
  rowTestId,
  footer,
  phoneList = true,
}: {
  table: TanstackTable<TData>
  /** Search, filters and the column menu, shown above the table (see DataTableToolbar). */
  toolbar?: React.ReactNode
  reorder?: DataTableReorder<TData>
  empty?: React.ReactNode
  pagination?: boolean
  className?: string
  rowHeight?: number
  rowTestId?: (row: TData) => string | undefined
  /** A totals line, by column id. */
  footer?: Record<string, React.ReactNode>
  /** False keeps the table on phones, for cells people type in. */
  phoneList?: boolean
}) {
  const list = usePhone() && phoneList
  const rows = table.getRowModel().rows
  const colSpan = table.getVisibleLeafColumns().length
  return (
    // In the backends the whole block is one card (Wix style): toolbar on top, the table under a divider, pagination in the footer.
    // Elsewhere (pop-ups) the toolbar and pagination sit outside a bordered table, as before.
    <div
      data-slot="data-table"
      className={cn(
        "flex w-full min-w-0 flex-col gap-3 in-data-backend:gap-0 in-data-backend:overflow-hidden in-data-backend:rounded-(--card-radius) in-data-backend:bg-card in-data-backend:shadow-(--card-shadow) in-data-backend:ring-1 in-data-backend:ring-(--card-ring) dark:in-data-backend:ring-foreground/10",
        className
      )}
    >
      {toolbar ? <div className="empty:hidden in-data-backend:p-4">{toolbar}</div> : null}
      <div className="overflow-hidden rounded-md border in-data-backend:rounded-none in-data-backend:border-x-0 in-data-backend:border-b-0 in-data-backend:first:border-t-0">
        {list ? (
          <PhoneList rows={rows} reorder={reorder} empty={empty} rowTestId={rowTestId} footer={footer} labels={Object.fromEntries(table.getAllLeafColumns().map((c) => [c.id, c.columnDef.meta?.label]))} />
        ) : (
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    className={cn("h-10 in-data-backend:h-12 in-data-backend:font-normal", header.column.columnDef.meta?.headerClassName)}
                    style={{ width: header.getSize() === 150 ? undefined : header.getSize(), minWidth: header.column.columnDef.meta?.minWidth }}
                  >
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          {reorder && rows.length > 0 ? (
            <Reorder.Group as="tbody" axis="y" values={reorder.values} onReorder={reorder.onReorder} className="[&_tr:last-child]:border-0">
              {rows.map((row) => (
                <ReorderRow key={row.id} row={row} enabled={reorder.enabled} onDragEnd={reorder.onDragEnd} />
              ))}
            </Reorder.Group>
          ) : (
            <TableBody>
              {rows.length ? (
                rows.map((row) => (
                  <OpenableRow
                    key={row.id}
                    data-state={row.getIsSelected() ? "selected" : undefined}
                    data-testid={rowTestId?.(row.original)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className={cn("py-2 in-data-backend:py-[15px]", cell.column.columnDef.meta?.cellClassName)} style={{ height: rowHeight, minWidth: cell.column.columnDef.meta?.minWidth }}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </OpenableRow>
                ))
              ) : (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={colSpan} className="h-24 text-center text-muted-foreground">
                    {empty}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          )}
          {footer && rows.length > 0 ? (
            <TableFooter>
              <TableRow>
                {table.getVisibleLeafColumns().map((column) => (
                  <TableCell key={column.id} className={column.columnDef.meta?.cellClassName}>
                    {footer[column.id]}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
        )}
      </div>
      {pagination ? <div className="in-data-backend:border-t in-data-backend:px-4 in-data-backend:py-3 max-md:empty:hidden"><DataTablePagination table={table} /></div> : null}
    </div>
  )
}

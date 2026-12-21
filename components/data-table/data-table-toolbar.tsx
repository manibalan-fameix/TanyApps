"use client"

import type { Table } from "@tanstack/react-table"

import { Children, isValidElement } from "react"

import { usePhone } from "@/components/app/phone"
import { DataTableSearch } from "@/components/data-table/data-table-search"
import { DataTableSortList } from "@/components/data-table/data-table-sort-list"
import { DataTableViewOptions } from "@/components/data-table/data-table-view-options"
import { cn } from "@/lib/utils"

/** The row above a table, laid out as in tablecn: search and filters (whatever you pass in) on the left, Sort and View on the right. On a phone, search takes the full width and the buttons sit in a row under it that slides sideways. */
export function DataTableToolbar<TData>({ table, labels, className, sortable = true, children }: { table: Table<TData>; labels?: Record<string, string>; className?: string; sortable?: boolean; children?: React.ReactNode }) {
  const phone = usePhone()
  if (phone) {
    const parts = Children.toArray(children)
    const main = parts.filter((c) => isValidElement(c) && (c.type === DataTableSearch || c.type === "form"))
    return (
      <div role="toolbar" aria-label="Table tools" className={cn("grid w-full gap-2.5", className)}>
        {main}
        <div className="app-chips -mx-4 flex items-center gap-2 overflow-x-auto px-4 empty:hidden">
          {parts.filter((c) => !main.includes(c))}
          {sortable ? <DataTableSortList table={table} labels={labels} /> : null}
        </div>
      </div>
    )
  }
  return (
    <div role="toolbar" aria-label="Table tools" className={cn("flex w-full flex-wrap items-center gap-2", className)}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
      <div className="ml-auto flex items-center gap-2">
        {sortable ? <DataTableSortList table={table} labels={labels} /> : null}
        <DataTableViewOptions table={table} labels={labels} />
      </div>
    </div>
  )
}

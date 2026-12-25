"use client"

import { GridTableIcon, KanbanIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { usePhone } from "@/components/app/phone"
import type { OrderRow } from "@/components/restaurant/order-row-actions"
import { OrdersBoard } from "@/components/restaurant/orders-board"
import { PageHeader } from "@/components/restaurant/page-header"
import { OrdersGrid } from "@/components/restaurant/restaurant-grids"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ORDERS_VIEW_COOKIE, type OrdersViewName } from "@/lib/restaurant/orders-view"
import type { WorkKind } from "@/lib/restaurant/orders"

/** The orders page's title with the Table / Kanban switch, and the view that was picked. The choice is remembered in this browser. A phone has one view: the orders at each step. */
export function OrdersView({ title, description, rows, work, initialView, now }: { title: string; description: string; rows: OrderRow[]; work: WorkKind; initialView: OrdersViewName; now: number }) {
  const [view, setView] = useState(initialView)
  const phone = usePhone()
  const pick = (next: OrdersViewName) => {
    setView(next)
    document.cookie = `${ORDERS_VIEW_COOKIE}=${next}; path=/orders; max-age=31536000; samesite=lax`
  }
  return (
    <>
      <PageHeader title={title} description={description}>
        {phone ? null : <Tabs value={view} onValueChange={(v) => pick(v as OrdersViewName)}>
          <TabsList aria-label="View">
            <TabsTrigger value="table">
              <HugeiconsIcon icon={GridTableIcon} strokeWidth={2} data-icon="inline-start" />
              Table
            </TabsTrigger>
            <TabsTrigger value="kanban">
              <HugeiconsIcon icon={KanbanIcon} strokeWidth={2} data-icon="inline-start" />
              Kanban
            </TabsTrigger>
          </TabsList>
        </Tabs>}
      </PageHeader>
      {phone || view === "kanban" ? <OrdersBoard rows={rows} work={work} loadedAt={now} /> : <OrdersGrid rows={rows} work={work} />}
    </>
  )
}

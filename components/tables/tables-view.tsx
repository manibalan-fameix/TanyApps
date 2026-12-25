"use client"

import { ListViewIcon, RestaurantTableIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { LiveTables } from "@/components/tables/live-tables"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { type LiveFloor, TABLES_VIEW_COOKIE, type TablesViewName } from "@/lib/tables/live"

/** The switch between the floor right now and the list of bookings. The choice is remembered in this browser. */
export function TablesView({ floor, initialView, list }: { floor: LiveFloor; initialView: TablesViewName; list: React.ReactNode }) {
  const [view, setView] = useState(initialView)
  const pick = (next: TablesViewName) => {
    setView(next)
    document.cookie = `${TABLES_VIEW_COOKIE}=${next}; path=/table-bookings; max-age=31536000; samesite=lax`
  }
  return (
    <>
      <Tabs value={view} onValueChange={(v) => pick(v as TablesViewName)}>
        <TabsList aria-label="View">
          <TabsTrigger value="live">
            <HugeiconsIcon icon={RestaurantTableIcon} strokeWidth={2} data-icon="inline-start" />
            Live tables
          </TabsTrigger>
          <TabsTrigger value="list">
            <HugeiconsIcon icon={ListViewIcon} strokeWidth={2} data-icon="inline-start" />
            All bookings
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {view === "live" ? <LiveTables initial={floor} /> : list}
    </>
  )
}

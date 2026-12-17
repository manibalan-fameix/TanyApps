import { dueConnections, tableMissing } from "../../erp/store"
import { syncConnection } from "../../erp/sync"
import type { Job } from "../scheduler"

/** Every connection is read at least this often; webhooks and "Sync now" bring it forward. */
export const ERP_SYNC_EVERY_MS = 5 * 60_000
/** One run's whole budget, kept well inside the cron route's time on Workers. */
const RUN_BUDGET_MS = 40_000

/**
 * Keeps shops in step with their ERP: reads items, prices and stock, sends accepted online orders. Runs every minute and
 * takes the connections that asked for a sync (webhook, Sync now, a read cut short) first, then the ones not read for five
 * minutes. Safe to repeat: items are set to the ERP's values, and an order is never sent twice (unique per order, and the
 * ERP is asked for the order's reference before posting).
 */
export const erpSyncJob: Job = {
  name: "erp-sync",
  async run() {
    const deadline = Date.now() + RUN_BUDGET_MS
    let rows
    try {
      rows = await dueConnections(ERP_SYNC_EVERY_MS, 10)
    } catch (error) {
      if (tableMissing(error)) return "ERP tables not migrated yet"
      throw error
    }
    let ok = 0
    let failed = 0
    for (const row of rows) {
      const left = deadline - Date.now()
      if (left < 5_000) break
      const outcome = await syncConnection(row, row.syncRequestedAt ? "webhook" : "schedule", Math.min(20_000, left - 2_000))
      if (outcome.ok) ok++
      else failed++
    }
    return `${ok} connection(s) synced, ${failed} failed, ${rows.length - ok - failed} left for the next run`
  },
}

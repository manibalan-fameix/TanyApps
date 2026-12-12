import { z } from "zod"

import { apiCaller, apiJson } from "@/lib/erp/api-auth"
import { desktopRowsToItems } from "@/lib/erp/desktop-file"
import { agentReader, isAgentProvider } from "@/lib/erp/profiles"
import { applyPushedItems, recordPushFailure } from "@/lib/erp/sync"
import { ErpError } from "@/lib/erp/types"

export const dynamic = "force-dynamic"

const MAX_ROWS = 20_000

const bodySchema = z.object({
  file: z.object({ name: z.string().trim().min(1).max(200), modifiedAt: z.string().max(40).optional() }),
  rows: z.array(z.array(z.string().max(500)).max(80)).min(1).max(MAX_ROWS),
})

/**
 * POST /api/erp/v1/agent/rows — Tany Connect sends the rows of the newest stock report in the shop's export folder (Busy,
 * Marg or other software). Tany finds the headings, reads items, prices and stock like "Paste a link", and applies them.
 * Shop-computer keys only, and only for software read through a folder.
 */
export async function POST(req: Request) {
  const caller = await apiCaller(req, { agentOnly: true })
  if ("error" in caller) return caller.error
  if (!isAgentProvider(caller.row.provider) || agentReader(caller.row.provider) !== "folder") {
    return apiJson({ error: "wrong_software", message: "This shop reads its software directly, not from a folder." }, 409)
  }
  if (caller.row.settings.pullItems === false) return apiJson({ ok: true, read: 0, updated: 0, created: 0, unmatched: 0, skipped: "pull_off" })
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return apiJson({ error: "invalid_json" }, 400)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return apiJson({ error: "invalid_rows", message: `The file has more than ${MAX_ROWS.toLocaleString("en-IN")} rows or very long cells.` }, 400)

  let items
  try {
    items = desktopRowsToItems(parsed.data.rows, caller.row.settings.columns)
  } catch (error) {
    if (!(error instanceof ErpError)) throw error
    const message = `${parsed.data.file.name}: ${error.message}`
    await recordPushFailure(caller.row, message)
    return apiJson({ error: "unreadable", message }, 422)
  }
  if (!items.length) {
    const message = `${parsed.data.file.name} has headings but no item rows.`
    await recordPushFailure(caller.row, message)
    return apiJson({ error: "unreadable", message }, 422)
  }
  // The report counts every sale made before it was saved; online orders since then are held back. A missing or future time
  // (a wrong clock on the shop computer) means now.
  const saved = Date.parse(parsed.data.file.modifiedAt ?? "")
  const baselineAt = Number.isFinite(saved) && saved <= Date.now() ? new Date(saved) : new Date()
  const counts = await applyPushedItems(caller.row, items, "agent", baselineAt)
  return apiJson({ ok: true, read: counts.read, updated: counts.updated, created: counts.created, unmatched: counts.unmatched })
}

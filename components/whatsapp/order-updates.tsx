import { and, asc, eq, sql } from "drizzle-orm"

import { Badge } from "@/components/ui/badge"
import { notifications } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { isPilotBusiness } from "@/lib/whatsapp/config"
import { messageView } from "@/lib/whatsapp/status-view"
import { UPDATE_LABEL, isUpdateKey } from "@/lib/whatsapp/updates"

/** The WhatsApp updates queued for one order. Nothing at all for businesses without WhatsApp. */
export async function OrderWhatsAppUpdates({ dealerId, orderId }: { dealerId: string; orderId: string }) {
  if (!isPilotBusiness(dealerId)) return null
  const rows = await scopedDb(dealerId).notifications.select(and(eq(notifications.channel, "whatsapp"), sql`${notifications.payload}->>'orderId' = ${orderId}`), { orderBy: [asc(notifications.createdAt)] })
  if (rows.length === 0) return null
  return (
    <div className="grid gap-2 rounded-lg border p-3 text-sm">
      <p className="font-medium">WhatsApp updates</p>
      <ul className="grid gap-2">
        {rows.map((row) => {
          const view = messageView(row)
          return (
            <li key={row.id} className="grid gap-0.5">
              <div className="flex items-center justify-between gap-3">
                <span>{isUpdateKey(row.template) ? UPDATE_LABEL[row.template] : row.template}</span>
                <Badge variant={view.tone}>{view.label}</Badge>
              </div>
              {view.reason ? <p className="text-xs text-muted-foreground">{view.reason}</p> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

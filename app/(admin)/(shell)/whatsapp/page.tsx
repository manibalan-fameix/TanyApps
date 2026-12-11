import { desc, eq, inArray } from "drizzle-orm"
import { redirect } from "next/navigation"

import { SimpleTable } from "@/components/data-table/simple-table"
import { SettingsPage } from "@/components/settings/settings-page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ConnectCard } from "@/components/whatsapp/connect-card"
import { DisconnectButton, RefreshTemplatesButton, ResumeButton, SendingSwitch } from "@/components/whatsapp/connection-controls"
import { UpdateActions } from "@/components/whatsapp/update-actions"
import { notifications, orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { isPilotBusiness, signupClientConfig, whatsappSendingEnabled } from "@/lib/whatsapp/config"
import { messageView, metaReason } from "@/lib/whatsapp/status-view"
import { TEMPLATES, UPDATE_KEYS, UPDATE_LABEL, isUpdateKey } from "@/lib/whatsapp/updates"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"

export const metadata = { title: "WhatsApp" }
export const dynamic = "force-dynamic"

const DESCRIPTION = "Send order updates from your own WhatsApp Business number."
const TEMPLATE_STATUS: Record<string, { label: string; tone: "default" | "secondary" | "destructive" | "outline" }> = {
  approved: { label: "Approved", tone: "default" },
  pending: { label: "In review", tone: "secondary" },
  rejected: { label: "Rejected", tone: "destructive" },
  not_submitted: { label: "Not submitted", tone: "outline" },
}

export default async function WhatsAppSettingsPage() {
  const { dealer, owner } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const ownerNote = owner ? undefined : "Only the owner can change these."
  const config = isPilotBusiness(dealer.id) ? signupClientConfig() : null
  // Checked before reading anything, so a business outside the pilot never depends on the WhatsApp tables.
  if (!isPilotBusiness(dealer.id))
    return (
      <SettingsPage title="WhatsApp" description={DESCRIPTION}>
        <p className="text-sm text-muted-foreground">Automatic WhatsApp updates are not available for your business yet. You can still message a customer yourself from any order.</p>
      </SettingsPage>
    )

  const db = scopedDb(dealer.id)
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  const connected = account !== undefined && account.status !== "disconnected"
  const templates = connected ? await db.whatsappTemplates.select() : []
  const messages = account ? await db.notifications.select(eq(notifications.channel, "whatsapp"), { orderBy: [desc(notifications.createdAt)], limit: 100 }) : []
  const orderIds = [...new Set(messages.flatMap((m) => (typeof m.payload.orderId === "string" ? [m.payload.orderId] : [])))]
  const codes = new Map(orderIds.length ? (await db.orders.select(inArray(orders.id, orderIds))).map((o) => [o.id, o.code]) : [])

  return (
    <div className="grid gap-4">
      <SettingsPage title="WhatsApp" description={DESCRIPTION} note={ownerNote}>
        <div className="grid gap-4">
          {!whatsappSendingEnabled() ? (
            <Alert>
              <AlertTitle>Sending is switched off</AlertTitle>
              <AlertDescription>Tanyverse has not turned on automatic messages yet. Nothing is sent to customers.</AlertDescription>
            </Alert>
          ) : null}
          {connected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                <div>
                  <p className="font-medium">{account.displayName || "Your WhatsApp number"}</p>
                  <p className="text-muted-foreground">{account.displayPhone}</p>
                </div>
                <Badge variant={account.status === "paused" ? "destructive" : "default"}>{account.status === "paused" ? "Paused" : "Connected"}</Badge>
              </div>
              {account.status === "paused" ? (
                <Alert variant="destructive">
                  <AlertTitle>Sending is paused</AlertTitle>
                  <AlertDescription>
                    <p>{metaReason(account.lastErrorCode)}</p>
                    <ResumeButton disabled={!owner} />
                  </AlertDescription>
                </Alert>
              ) : (
                <SendingSwitch on={account.updatesEnabled} disabled={!owner} />
              )}
              <DisconnectButton disabled={!owner} />
            </>
          ) : config ? (
            <ConnectCard config={config} disabled={!owner} />
          ) : (
            <p className="text-sm text-muted-foreground">WhatsApp sign-up is not set up on Tanyverse yet.</p>
          )}
        </div>
      </SettingsPage>

      {connected ? (
        <Card>
          <CardHeader>
            <CardTitle>Order messages</CardTitle>
            <CardDescription>Meta reviews each message before it can be sent.</CardDescription>
            <CardAction><RefreshTemplatesButton disabled={!owner} /></CardAction>
          </CardHeader>
          <CardContent>
            <SimpleTable
              searchPlaceholder="Search messages..."
              columns={[{ title: "Update" }, { title: "Message" }, { title: "Meta review" }, { title: "Sends" }, { title: "" }]}
              rows={UPDATE_KEYS.map((key) => {
                const template = templates.find((t) => t.updateKey === key)
                const review = TEMPLATE_STATUS[template?.status ?? "not_submitted"] ?? TEMPLATE_STATUS.not_submitted
                const usable = template?.status === "approved" && template.category === "utility"
                const on = !account.disabledUpdates.includes(key)
                return {
                  id: key,
                  cells: [
                    UPDATE_LABEL[key],
                    <span key="body" className="text-muted-foreground">{TEMPLATES[key].body}</span>,
                    <div key="review" className="grid justify-items-start gap-1">
                      <Badge variant={review.tone}>{review.label}</Badge>
                      {template && template.category !== "utility" ? <span className="text-xs text-destructive">Meta classed this as {template.category}, so Tanyverse will not send it.</span> : null}
                      {template?.rejectionReason ? <span className="text-xs text-muted-foreground">{template.rejectionReason}</span> : null}
                    </div>,
                    !on ? "Off" : usable ? "On" : template?.status === "pending" ? "When approved" : "Not sending",
                    <UpdateActions key="actions" update={key} label={UPDATE_LABEL[key]} on={on} disabled={!owner} />,
                  ],
                }
              })}
            />
          </CardContent>
        </Card>
      ) : null}

      {account ? (
        <Card>
          <CardHeader>
            <CardTitle>Recent messages</CardTitle>
            <CardDescription>The last 100. &quot;Delivered&quot; means it reached the customer&apos;s phone.</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleTable
              empty="No messages yet. They appear when an order with WhatsApp updates changes."
              searchPlaceholder="Search by order or status..."
              columns={[{ title: "Order" }, { title: "Update" }, { title: "Status" }, { title: "Details" }, { title: "Time" }]}
              rows={messages.map((m) => {
                const view = messageView(m)
                return {
                  id: m.id,
                  cells: [
                    codes.get(String(m.payload.orderId)) ?? "Removed",
                    isUpdateKey(m.template) ? UPDATE_LABEL[m.template] : m.template,
                    <Badge key="status" variant={view.tone}>{view.label}</Badge>,
                    <span key="why" className="text-muted-foreground">{view.reason ?? ""}</span>,
                    m.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }),
                  ],
                }
              })}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

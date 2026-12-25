import { and, desc, eq, inArray } from "drizzle-orm"
import Link from "next/link"
import { redirect } from "next/navigation"

import { SimpleTable } from "@/components/data-table/simple-table"
import { SettingsPage } from "@/components/settings/settings-page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ConnectCard } from "@/components/whatsapp/connect-card"
import { ConnectedOverview } from "@/components/whatsapp/connected-overview"
import { RefreshTemplatesButton } from "@/components/whatsapp/connection-controls"
import { SetupSteps } from "@/components/whatsapp/setup-steps"
import { UpdateActions } from "@/components/whatsapp/update-actions"
import { WhatsAppTabs } from "@/components/whatsapp/whatsapp-tabs"
import { effectivePlanKey } from "@/lib/billing/state"
import { notifications, orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { getPlan } from "@/lib/plans"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { canUseWhatsApp, signupClientConfig, whatsappSendingEnabled } from "@/lib/whatsapp/config"
import { messageView, metaReason } from "@/lib/whatsapp/status-view"
import { isUpdateKey, messageKind, previewOf, templateFor, updateLabel, updatesFor } from "@/lib/whatsapp/updates"
import { LOGIN_CODE_KEY } from "@/lib/whatsapp/templates"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "WhatsApp" }
export const dynamic = "force-dynamic"

const DESCRIPTION = "Connect your own WhatsApp Business number. Customers get updates about their orders, the auto-reply bot answers their questions, and you can send them your own approved messages."
const TEMPLATE_STATUS: Record<string, { label: string; tone: "live" | "secondary" | "destructive" }> = {
  approved: { label: "Approved", tone: "live" },
  pending: { label: "In review", tone: "secondary" },
  rejected: { label: "Rejected", tone: "destructive" },
  not_submitted: { label: "Not submitted", tone: "secondary" },
}

export default async function WhatsAppSettingsPage() {
  const { dealer, owner } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const ownerNote = owner ? undefined : "Only the owner can change these."
  const config = canUseWhatsApp(dealer.id) ? signupClientConfig() : null
  // Checked before reading anything, so a business that cannot use it yet never depends on the WhatsApp tables.
  if (!canUseWhatsApp(dealer.id))
    return (
      <SettingsPage title="WhatsApp" description={DESCRIPTION}>
        <p className="text-sm text-muted-foreground">Automatic WhatsApp updates are not available for your business yet. You can still message a customer yourself from any order.</p>
      </SettingsPage>
    )

  const kind = messageKind(dealer.industry, dealer.businessType)
  const noun = kind === "order" ? "order" : "booking"
  const db = scopedDb(dealer.id)
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  const connected = account !== undefined && account.status !== "disconnected"
  const inPlan = getPlan(effectivePlanKey(dealer)).whatsappUpdates
  const templates = connected ? await db.whatsappTemplates.select() : []
  const sendable = updatesFor(kind)
  const messages = account ? await db.notifications.select(and(eq(notifications.channel, "whatsapp"), eq(notifications.recipientType, "customer"))!, { orderBy: [desc(notifications.createdAt)], limit: 100 }) : []
  const orderIds = [...new Set(messages.flatMap((m) => (typeof m.payload.orderId === "string" ? [m.payload.orderId] : [])))]
  const codes = new Map(orderIds.length ? (await db.orders.select(inArray(orders.id, orderIds))).map((o) => [o.id, o.code]) : [])
  const ownNames = new Map(messages.some((m) => m.template.startsWith("custom:")) ? (await db.whatsappMessageTemplates.select()).map((t) => [`custom:${t.id}`, t.name]) : [])

  return (
    <div className="grid gap-4">
      <SettingsPage title="WhatsApp" description={DESCRIPTION} note={ownerNote} tabs={<WhatsAppTabs active="/whatsapp" />}>
        <div className="grid gap-4">
          {!inPlan ? (
            <Alert>
              <AlertTitle>Automatic messages come with the Growth plan</AlertTitle>
              <AlertDescription>
                <p>{connected ? "Your number stays connected, but nothing is sent on your current plan." : `Upgrade to tell customers about each step of their ${noun}, from your own WhatsApp number.`} You can still message a customer yourself from any {noun}.</p>
                <Link href="/settings/billing" className={buttonVariants({ size: "sm", className: "mt-2 no-underline!" })}>See plans<HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Link>
              </AlertDescription>
            </Alert>
          ) : null}
          {!whatsappSendingEnabled() && inPlan && !connected ? (
            <Alert>
              <AlertTitle>Sending is switched off</AlertTitle>
              <AlertDescription>Tany has not turned on automatic messages yet. Nothing is sent to customers.</AlertDescription>
            </Alert>
          ) : null}
          {connected ? (
            <ConnectedOverview
              name={account.displayName || "Your WhatsApp number"}
              phone={account.displayPhone ?? ""}
              paused={account.status === "paused"}
              pausedReason={metaReason(account.lastErrorCode)}
              updatesOn={account.updatesEnabled}
              approved={sendable.filter((key) => templates.some((t) => t.updateKey === key && t.name === templateFor(kind, key).name && t.status === "approved")).length}
              total={sendable.length}
              platformSending={whatsappSendingEnabled()}
              canEdit={owner}
            />
          ) : !inPlan ? null : (
            <>
              <SetupSteps />
              {config ? (
                <ConnectCard config={config} disabled={!owner} />
              ) : (
                <Alert>
                  <AlertTitle>Connecting is not open yet</AlertTitle>
                  <AlertDescription>Tany is finishing its own setup with Meta. You can connect your number here once that is done.</AlertDescription>
                </Alert>
              )}
            </>
          )}
        </div>
      </SettingsPage>

      {connected ? (
        <Card>
          <CardHeader>
            <CardTitle>{noun === "order" ? "Order messages" : "Booking messages"}</CardTitle>
            <CardDescription>Shown with sample details. Meta reviews each message before it can be sent.</CardDescription>
            <CardAction><RefreshTemplatesButton disabled={!owner} /></CardAction>
          </CardHeader>
          <CardContent>
            <SimpleTable
              searchPlaceholder="Search messages..."
              columns={[{ title: "Update" }, { title: "Message" }, { title: "Meta review" }, { title: "Sends" }, { title: "" }]}
              rows={updatesFor(kind).map((key) => {
                const definition = templateFor(kind, key)
                const template = templates.find((t) => t.updateKey === key && t.name === definition.name)
                const review = TEMPLATE_STATUS[template?.status ?? "not_submitted"] ?? TEMPLATE_STATUS.not_submitted
                const usable = template?.status === "approved" && template.category === "utility"
                const on = !account.disabledUpdates.includes(key)
                return {
                  id: key,
                  cells: [
                    updateLabel(kind, key),
                    <span key="body" className="text-muted-foreground">{previewOf(definition)}</span>,
                    <div key="review" className="grid justify-items-start gap-1">
                      <Badge variant={review.tone}>{review.label}</Badge>
                      {template && template.category !== "utility" ? <span className="text-xs text-destructive">Meta classed this as {template.category}, so Tany will not send it.</span> : null}
                      {template?.rejectionReason ? <span className="text-xs text-muted-foreground">{template.rejectionReason}</span> : null}
                    </div>,
                    !on ? "Off" : usable ? "On" : template?.status === "pending" ? "When approved" : "Not sending",
                    <UpdateActions key="actions" update={key} label={updateLabel(kind, key)} on={on} disabled={!owner} />,
                  ],
                }
              })}
            />
          </CardContent>
        </Card>
      ) : null}

      {connected ? <SignInCodesCard template={templates.find((t) => t.updateKey === LOGIN_CODE_KEY)} sending={inPlan && whatsappSendingEnabled() && account.status === "connected"} /> : null}

      {account ? (
        <Card>
          <CardHeader>
            <CardTitle>Recent messages</CardTitle>
            <CardDescription>The last 100. &quot;Delivered&quot; means it reached the customer&apos;s phone.</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleTable
              empty={`No messages yet. They appear when the status of ${noun === "order" ? "an order" : "a booking"} with WhatsApp updates changes.`}
              searchPlaceholder={`Search by ${noun} or status...`}
              columns={[{ title: noun === "order" ? "Order" : "Booking" }, { title: "Update" }, { title: "Status" }, { title: "Details" }, { title: "Time" }]}
              rows={messages.map((m) => {
                const view = messageView(m)
                return {
                  id: m.id,
                  cells: [
                    m.template.startsWith("custom:") ? "Your message" : codes.get(String(m.payload.orderId)) ?? "Removed",
                    isUpdateKey(m.template) ? updateLabel(kind, m.template) : m.template.startsWith("custom:") ? ownNames.get(m.template) ?? "Deleted message" : m.template,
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

/**
 * Customers' sign-in codes from the shop's own number (Growth and up), instead of an SMS from Tany. Meta writes the words of
 * Authentication templates and bills each code to the shop's WhatsApp account.
 */
function SignInCodesCard({ template, sending }: { template?: { status: string; category: string; rejectionReason: string | null }; sending: boolean }) {
  const approved = template?.status === "approved" && template.category === "authentication"
  const state = !sending ? { label: "Not sending", tone: "secondary" as const }
    : approved ? { label: "On", tone: "live" as const }
      : template?.status === "pending" ? { label: "In review", tone: "secondary" as const }
        : { label: "Not set up", tone: "destructive" as const }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Customer sign-in codes</CardTitle>
        <CardDescription>
          When customers sign in to your shop, their 6-digit code comes on WhatsApp from your number instead of by SMS. Meta charges your WhatsApp account for each code at its Authentication rate. Customers can still ask for an SMS code if WhatsApp does not reach them.
        </CardDescription>
        <CardAction><Badge variant={state.tone}>{state.label}</Badge></CardAction>
      </CardHeader>
      {template?.rejectionReason && !approved ? (
        <CardContent>
          <p className="text-sm text-muted-foreground">Meta: {template.rejectionReason} Use Refresh above to try again.</p>
        </CardContent>
      ) : null}
    </Card>
  )
}

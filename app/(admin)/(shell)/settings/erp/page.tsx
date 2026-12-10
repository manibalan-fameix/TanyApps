import { asc, inArray } from "drizzle-orm"
import { redirect } from "next/navigation"

import { SettingsPage } from "@/components/settings/settings-page"
import { ConnectionPanel, ErpCatalogue } from "@/components/settings/erp/erp-connect"
import { ApiKeysPanel, ItemLinksTable, OrderExportsTable, SyncHistoryTable } from "@/components/settings/erp/erp-tables"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getDealerContext } from "@/lib/auth/context"
import { scopedDb } from "@/lib/db/scoped"
import { menuItems, orders } from "@/lib/db/schema"
import { adminUrl } from "@/lib/env"
import { currentDevice, type DeviceView } from "@/lib/erp/devices"
import { ERP_PROFILES, isAgentProvider } from "@/lib/erp/profiles"
import { getErpConnection, itemLinks, listApiKeys, orderExports, recentSyncRuns, tableMissing } from "@/lib/erp/store"
import { zohoOAuthReady } from "@/lib/erp/zoho-oauth"
import { ORDER_INDUSTRIES } from "@/lib/verticals"

export const metadata = { title: "ERP & billing software" }
export const dynamic = "force-dynamic"

const TITLE = "ERP & billing software"
const DESCRIPTION = "Connect Tally, Zoho, ERPNext, Odoo or any software. Prices and stock stay live in your online shop, and online orders go back to your books."

const FLASH: Record<string, string> = {
  owner: "Only the owner can connect business software.",
  zoho_not_set_up: "Sign in with Zoho is not set up yet. Paste a Self Client's keys instead.",
  zoho_denied: "Zoho access was not allowed.",
  zoho_state: "That Zoho sign-in expired or was for another account. Try again.",
}

export default async function ErpSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const query = await searchParams

  if (!ctx.dealerInDb) return <SettingsPage title={TITLE} description={DESCRIPTION}><p className="text-sm text-muted-foreground">Not available in the local demo account.</p></SettingsPage>
  // Products, prices and stock live in the shop catalogue, which product-selling businesses have (TanyRetail first, TanyEats too).
  if (!(ORDER_INDUSTRIES as readonly string[]).includes(ctx.dealer.industry)) return <SettingsPage title={TITLE} description={DESCRIPTION}><p className="text-sm text-muted-foreground">ERP connections are for shops that sell products, like TanyRetail. Switch to your shop to connect its software.</p></SettingsPage>
  if (ctx.role !== "owner") return <SettingsPage title={TITLE} description={DESCRIPTION}><p className="text-sm text-muted-foreground">Only the owner can connect business software.</p></SettingsPage>

  const dealerId = ctx.dealer.id
  const { ready, connection } = await getErpConnection(dealerId)
  if (!ready) {
    return (
      <SettingsPage title={TITLE} description={DESCRIPTION}>
        <p className="text-sm text-muted-foreground">ERP connections need a database update (migration 0056) before they can be used here.</p>
      </SettingsPage>
    )
  }

  const db = scopedDb(dealerId)
  const [links, runs, exportsRaw, keys, products] = connection
    ? await Promise.all([itemLinks(dealerId, connection.id), recentSyncRuns(dealerId), orderExports(dealerId), listApiKeys(dealerId), db.menuItems.select(undefined, { orderBy: [asc(menuItems.name)], limit: 5000 })])
    : [[], [], [], await listApiKeys(dealerId), []]
  const codes = exportsRaw.length ? new Map((await db.orders.select(inArray(orders.id, exportsRaw.map((e) => e.orderId)))).map((o) => [o.id, o.code])) : new Map<string, string>()
  const exportsRows = exportsRaw.map((e) => ({ ...e, orderCode: codes.get(e.orderId) ?? "—" }))
  const unmatched = links.filter((l) => !l.itemId && !l.ignored).length
  // A shop computer's status. Missing table (migration 0057 not applied yet): shown as no computer, the rest still works.
  let device: DeviceView | null = null
  if (connection && isAgentProvider(connection.provider)) {
    try {
      device = await currentDevice(dealerId)
    } catch (error) {
      if (!tableMissing(error)) throw error
    }
  }
  const downloadUrl = connectDownloadUrl(process.env.TANY_CONNECT_DOWNLOAD_URL)
  const showKeys = !connection || connection.provider === "tany_api" || connection.provider === "feed"

  const flashError = query.error ? (query.message ?? FLASH[query.error] ?? "Could not connect. Try again.") : null
  const flashOk = query.connected && query.connected in ERP_PROFILES ? `${ERP_PROFILES[query.connected as keyof typeof ERP_PROFILES].label} is connected. The first sync starts now.` : null

  return (
    <SettingsPage title={TITLE} description={DESCRIPTION}>
      {flashError ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{flashError}</p> : null}
      {flashOk ? <p className="rounded-lg border p-3 text-sm">{flashOk}</p> : null}
      {connection ? <ConnectionPanel connection={connection} unmatched={unmatched} device={device} /> : null}

      <Tabs defaultValue={connection ? (unmatched ? "items" : "history") : "software"} className="mt-2">
        <TabsList className="flex-wrap">
          <TabsTrigger value="software">Software</TabsTrigger>
          {connection ? <TabsTrigger value="items">Items{unmatched ? ` (${unmatched} to match)` : ""}</TabsTrigger> : null}
          {connection && ERP_PROFILES[connection.provider].pushesOrders ? <TabsTrigger value="orders">Orders</TabsTrigger> : null}
          {connection ? <TabsTrigger value="history">History</TabsTrigger> : null}
          {showKeys ? <TabsTrigger value="api">API keys</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="software" className="pt-4">
          <ErpCatalogue connected={connection} oauthReady={zohoOAuthReady()} downloadUrl={downloadUrl} />
        </TabsContent>
        {connection ? (
          <>
            <TabsContent value="items" className="pt-4">
              <ItemLinksTable rows={links} products={products.map((p) => ({ id: p.id, name: p.name }))} />
            </TabsContent>
            <TabsContent value="orders" className="pt-4">
              <OrderExportsTable rows={exportsRows} />
            </TabsContent>
            <TabsContent value="history" className="pt-4">
              <SyncHistoryTable rows={runs} />
            </TabsContent>
          </>
        ) : null}
        {showKeys ? (
          <TabsContent value="api" className="pt-4">
            <ApiKeysPanel rows={keys} baseUrl={adminUrl("").replace(/\/$/, "")} />
          </TabsContent>
        ) : null}
      </Tabs>
    </SettingsPage>
  )
}

/** The installer link: https only, except a link on this computer while developing. */
function connectDownloadUrl(url: string | undefined) {
  if (!url) return null
  if (url.startsWith("https://")) return url
  if (process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) return url
  return null
}

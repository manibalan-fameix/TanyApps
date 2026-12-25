import { erpJson, toRupees, toUnits } from "../http"
import { ErpError, type AdapterContext, type ErpAdapter, type ErpOrder, type PostedOrder } from "../types"

/**
 * Zoho Books and Zoho Inventory share accounts, tokens and most of their API, so one adapter serves both.
 *
 * Credentials hold either a Self Client the owner made (clientId, clientSecret, refreshToken) or, after "Sign in with Zoho",
 * Tany's own Zoho app (mode "app": the client id and secret come from ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET). The short-lived
 * access token is cached in the same encrypted blob.
 */

type Flavour = "books" | "inventory"

const LABEL: Record<Flavour, string> = { books: "Zoho Books", inventory: "Zoho Inventory" }
const PATH: Record<Flavour, string> = { books: "/books/v3", inventory: "/inventory/v1" }
/** Online orders are booked against one customer in Zoho, made on first connect, with the buyer's details in the notes. */
export const ZOHO_ONLINE_CUSTOMER = "Tany online orders"

/** Zoho's account servers per data centre. A callback naming any other host is refused. */
const ACCOUNTS_HOSTS = ["accounts.zoho.in", "accounts.zoho.com", "accounts.zoho.eu", "accounts.zoho.com.au", "accounts.zoho.jp", "accounts.zoho.ca", "accounts.zoho.sa", "accounts.zoho.uk", "accounts.zohocloud.ca"]
export const isZohoAccountsServer = (raw: string) => {
  try {
    const url = new URL(raw)
    return url.protocol === "https:" && ACCOUNTS_HOSTS.includes(url.hostname)
  } catch {
    return false
  }
}
const isZohoApiDomain = (raw: string) => {
  try {
    const url = new URL(raw)
    return url.protocol === "https:" && /^www\.zohoapis\.(in|com|eu|com\.au|jp|ca|sa|uk)$/.test(url.hostname)
  } catch {
    return false
  }
}

function appKeys(ctx: AdapterContext) {
  if (ctx.credentials.mode === "app") {
    const id = process.env.ZOHO_CLIENT_ID
    const secret = process.env.ZOHO_CLIENT_SECRET
    if (!id || !secret) throw new ErpError("Sign in with Zoho is not set up on this server. Paste a Self Client's keys instead.", "auth")
    return { id, secret }
  }
  return { id: ctx.credentials.clientId, secret: ctx.credentials.clientSecret }
}

type TokenAnswer = { access_token?: string; expires_in?: number; api_domain?: string; error?: string }

async function accessToken(ctx: AdapterContext): Promise<{ token: string; api: string }> {
  const c = ctx.credentials
  const api = c.apiDomain && isZohoApiDomain(c.apiDomain) ? c.apiDomain : "https://www.zohoapis.in"
  if (c.accessToken && Number(c.accessTokenExpiresAt) > Date.now() + 60_000) return { token: c.accessToken, api }
  const keys = appKeys(ctx)
  const accounts = c.accountsServer && isZohoAccountsServer(c.accountsServer) ? c.accountsServer : "https://accounts.zoho.in"
  const params = new URLSearchParams({ refresh_token: c.refreshToken ?? "", client_id: keys.id ?? "", client_secret: keys.secret ?? "", grant_type: "refresh_token" })
  const answer = await erpJson<TokenAnswer>(`${accounts}/oauth/v2/token?${params}`, { method: "POST", label: "Zoho" })
  if (!answer.access_token) throw new ErpError(answer.error === "invalid_code" || answer.error === "invalid_client" ? "Zoho did not accept the keys. Connect again." : "Zoho did not give Tany access. Connect again.", "auth")
  const nextApi = answer.api_domain && isZohoApiDomain(answer.api_domain) ? answer.api_domain : api
  await ctx.saveCredentials({ ...c, accessToken: answer.access_token, accessTokenExpiresAt: String(Date.now() + (answer.expires_in ?? 3600) * 1000), apiDomain: nextApi })
  return { token: answer.access_token, api: nextApi }
}

type ZohoAnswer = { code?: number; message?: string } & Record<string, unknown>

async function call<T extends ZohoAnswer>(flavour: Flavour, ctx: AdapterContext, path: string, init: { method?: string; query?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  const { token, api } = await accessToken(ctx)
  const query = new URLSearchParams(init.query ?? {})
  if (ctx.credentials.organizationId) query.set("organization_id", ctx.credentials.organizationId)
  const answer = await erpJson<T>(`${api}${PATH[flavour]}${path}?${query}`, {
    method: init.method,
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    label: LABEL[flavour],
  })
  if (answer.code && answer.code !== 0) throw new ErpError(`${LABEL[flavour]}: ${(answer.message ?? "request refused").slice(0, 200)}`, "data")
  return answer
}

type ZohoItem = { item_id: string; name: string; sku?: string; rate?: number; stock_on_hand?: number; available_stock?: number; actual_available_stock?: number; hsn_or_sac?: string; tax_percentage?: number; unit?: string; status?: string; ean?: string; upc?: string; isbn?: string; item_type?: string; product_type?: string }

const docKind = (externalId: string) => (externalId.startsWith("inv:") ? "invoices" : "salesorders")
const rawId = (externalId: string) => externalId.replace(/^(so|inv):/, "")

function notes(order: ErpOrder) {
  return [`Tany online order ${order.code}`, order.customerName, order.customerPhone, order.address ?? "", `${order.fulfilment} · ${order.paymentMethod === "online" ? "paid online" : "pay on delivery"}`].filter(Boolean).join("\n").slice(0, 2000)
}

const day = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)

export function zohoAdapter(flavour: Flavour): ErpAdapter {
  return {
    async test(ctx) {
      const orgs = await call<ZohoAnswer & { organizations?: { organization_id: string; name: string }[] }>(flavour, ctx, "/organizations")
      const org = ctx.credentials.organizationId ? orgs.organizations?.find((o) => o.organization_id === ctx.credentials.organizationId) : orgs.organizations?.[0]
      if (!org) throw new ErpError(`No ${LABEL[flavour]} organisation was found for this account.`, "auth")
      if (!ctx.credentials.organizationId) await ctx.saveCredentials({ ...ctx.credentials, organizationId: org.organization_id })
      const withOrg = { ...ctx, credentials: { ...ctx.credentials, organizationId: org.organization_id } }
      const found = await call<ZohoAnswer & { contacts?: { contact_id: string; contact_name: string }[] }>(flavour, withOrg, "/contacts", { query: { contact_name: ZOHO_ONLINE_CUSTOMER } })
      let customerId = found.contacts?.find((c) => c.contact_name === ZOHO_ONLINE_CUSTOMER)?.contact_id
      if (!customerId) {
        const made = await call<ZohoAnswer & { contact?: { contact_id: string } }>(flavour, withOrg, "/contacts", { method: "POST", body: { contact_name: ZOHO_ONLINE_CUSTOMER, contact_type: "customer" } })
        customerId = made.contact?.contact_id
      }
      return { accountLabel: org.name, settings: { customerId: customerId ?? undefined } }
    },

    async pull(ctx, page) {
      const n = Math.max(1, Number(page ?? 1) || 1)
      const answer = await call<ZohoAnswer & { items?: ZohoItem[]; page_context?: { has_more_page?: boolean } }>(flavour, ctx, "/items", { query: { page: String(n), per_page: "200" } })
      const items = (answer.items ?? [])
        .filter((i) => i.item_type !== "service" && i.product_type !== "service")
        .map((i) => ({
          externalId: i.item_id,
          code: i.sku || i.item_id,
          name: i.name,
          price: toRupees(i.rate),
          stock: flavour === "inventory" || i.stock_on_hand !== undefined ? toUnits(i.available_stock ?? i.actual_available_stock ?? i.stock_on_hand) : undefined,
          barcode: i.ean || i.upc || i.isbn || undefined,
          hsn: i.hsn_or_sac || undefined,
          gst: typeof i.tax_percentage === "number" ? i.tax_percentage : undefined,
          unit: i.unit || undefined,
          active: i.status ? i.status === "active" : undefined,
        }))
      return { items, next: answer.page_context?.has_more_page ? String(n + 1) : null }
    },

    async findOrder(ctx, code) {
      const kind = ctx.settings.orderDocument === "invoice" ? "invoices" : "salesorders"
      const answer = await call<ZohoAnswer & Record<string, { reference_number?: string; salesorder_id?: string; salesorder_number?: string; invoice_id?: string; invoice_number?: string; status?: string }[]>>(flavour, ctx, `/${kind}`, { query: { search_text: code } })
      const hit = (answer[kind] ?? []).find((d) => d.reference_number === code && d.status !== "void")
      if (!hit) return null
      return kind === "invoices" ? { externalId: `inv:${hit.invoice_id}`, number: hit.invoice_number ?? "" } : { externalId: `so:${hit.salesorder_id}`, number: hit.salesorder_number ?? "" }
    },

    async pushOrder(ctx, order): Promise<PostedOrder> {
      if (!ctx.settings.customerId) throw new ErpError(`Reconnect ${LABEL[flavour]} so Tany can make the "${ZOHO_ONLINE_CUSTOMER}" customer.`, "auth")
      const body = {
        customer_id: ctx.settings.customerId,
        date: day(order.createdAt),
        reference_number: order.code,
        line_items: order.lines.map((l) => ({ item_id: l.externalId, quantity: l.qty, rate: l.price })),
        // A shop's prices include GST: Zoho takes the tax out of the rate instead of adding it.
        ...(order.pricesIncludeGst ? { is_inclusive_tax: true } : {}),
        shipping_charge: order.deliveryFee || undefined,
        ...(order.discount > 0 ? { discount: order.discount, discount_type: "entity_level", is_discount_before_tax: true } : {}),
        notes: notes(order),
      }
      if (ctx.settings.orderDocument === "invoice") {
        const made = await call<ZohoAnswer & { invoice?: { invoice_id: string; invoice_number: string } }>(flavour, ctx, "/invoices", { method: "POST", body })
        if (!made.invoice) throw new ErpError(`${LABEL[flavour]} did not return the invoice.`)
        return { externalId: `inv:${made.invoice.invoice_id}`, number: made.invoice.invoice_number }
      }
      const made = await call<ZohoAnswer & { salesorder?: { salesorder_id: string; salesorder_number: string } }>(flavour, ctx, "/salesorders", { method: "POST", body })
      if (!made.salesorder) throw new ErpError(`${LABEL[flavour]} did not return the sales order.`)
      // Drafts do not hold stock; confirm it. A failure here leaves a draft the owner can confirm by hand, so it is not fatal.
      await call(flavour, ctx, `/salesorders/${made.salesorder.salesorder_id}/status/${flavour === "books" ? "open" : "confirmed"}`, { method: "POST" }).catch(() => undefined)
      return { externalId: `so:${made.salesorder.salesorder_id}`, number: made.salesorder.salesorder_number }
    },

    async cancelOrder(ctx, posted) {
      await call(flavour, ctx, `/${docKind(posted.externalId)}/${rawId(posted.externalId)}/status/void`, { method: "POST" })
    },
  }
}

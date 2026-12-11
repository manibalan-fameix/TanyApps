import { erpJson } from "./http"
import { isZohoAccountsServer } from "./adapters/zoho"
import { ErpError } from "./types"

export const ZOHO_SCOPES = {
  zoho_books: "ZohoBooks.settings.READ,ZohoBooks.contacts.ALL,ZohoBooks.salesorders.ALL,ZohoBooks.invoices.ALL",
  zoho_inventory: "ZohoInventory.settings.READ,ZohoInventory.items.READ,ZohoInventory.contacts.ALL,ZohoInventory.salesorders.ALL,ZohoInventory.invoices.ALL",
} as const

/** Sign in with Zoho needs Tany's own Zoho app (api-console.zoho.in, server-based client). Without it, Self Client keys still work. */
export const zohoOAuthReady = () => Boolean(process.env.ZOHO_CLIENT_ID && process.env.ZOHO_CLIENT_SECRET)

/** Swaps the code Zoho sent back for a refresh token, at the data centre Zoho named (checked against Zoho's own hosts). */
export async function exchangeZohoCode(code: string, accountsServer: string, redirectUri: string) {
  if (!isZohoAccountsServer(accountsServer)) throw new ErpError("Zoho sent Tanyverse back from an unknown address. Try again.", "auth")
  const params = new URLSearchParams({ grant_type: "authorization_code", client_id: process.env.ZOHO_CLIENT_ID ?? "", client_secret: process.env.ZOHO_CLIENT_SECRET ?? "", redirect_uri: redirectUri, code })
  const answer = await erpJson<{ refresh_token?: string; access_token?: string; expires_in?: number; api_domain?: string; error?: string }>(`${accountsServer}/oauth/v2/token?${params}`, { method: "POST", label: "Zoho" })
  if (!answer.refresh_token || !answer.access_token) throw new ErpError("Zoho did not give Tanyverse access. Try again, and allow access when asked.", "auth")
  return {
    mode: "app",
    refreshToken: answer.refresh_token,
    accountsServer,
    apiDomain: answer.api_domain ?? "https://www.zohoapis.in",
    accessToken: answer.access_token,
    accessTokenExpiresAt: String(Date.now() + (answer.expires_in ?? 3600) * 1000),
  }
}

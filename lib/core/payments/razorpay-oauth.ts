// "Connect with Razorpay": a business lets Tany's partner application use its own Razorpay account. Money settles straight to the
// business; Tany only holds tokens. Docs: razorpay.com/docs/partners/technology-partners/onboard-businesses/integrate-oauth
const AUTH = "https://auth.razorpay.com"

export const RAZORPAY_OAUTH_CALLBACK = "/api/payments/razorpay/callback"

export type RazorpayOAuthConfig = { clientId: string; clientSecret: string; mode: "test" | "live" }

/** Tany's partner application, or null when it is not set up. Test mode unless RAZORPAY_OAUTH_MODE is exactly "live". */
export function razorpayOAuthConfig(): RazorpayOAuthConfig | null {
  const clientId = process.env.RAZORPAY_OAUTH_CLIENT_ID?.trim()
  const clientSecret = process.env.RAZORPAY_OAUTH_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret, mode: process.env.RAZORPAY_OAUTH_MODE?.trim() === "live" ? "live" : "test" }
}

export type RazorpayTokens = { publicToken: string; accessToken: string; refreshToken: string; accountId: string; expiresAt: number }

/** `status` is Razorpay's HTTP status. The message never holds a token or the client secret. */
export class RazorpayOAuthError extends Error {
  constructor(
    readonly status: number,
    description: string,
  ) {
    super(`Razorpay sign-in ${status}: ${description}`)
    this.name = "RazorpayOAuthError"
  }
}

async function post(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(`${AUTH}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const json = (await res.json().catch(() => null)) as (Record<string, unknown> & { error?: { description?: string } }) | null
  if (!res.ok || !json) throw new RazorpayOAuthError(res.status, json?.error?.description ?? "request failed")
  return json
}

function readTokens(json: Record<string, unknown>, config: RazorpayOAuthConfig, knownAccountId?: string): RazorpayTokens {
  const text = (key: string) => (typeof json[key] === "string" ? (json[key] as string) : "")
  const tokens = {
    publicToken: text("public_token"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    accountId: text("razorpay_account_id") || (knownAccountId ?? ""),
    expiresAt: Date.now() + (Number(json.expires_in) || 90 * 86_400) * 1000,
  }
  if (!tokens.publicToken || !tokens.accessToken || !tokens.refreshToken || !tokens.accountId) throw new RazorpayOAuthError(200, "the answer was incomplete")
  // A live token on a test setup (or the reverse) would take real money by mistake, or none at all.
  if (!tokens.publicToken.startsWith(`rzp_${config.mode}_`)) throw new RazorpayOAuthError(200, `expected a ${config.mode} mode token`)
  return tokens
}

export function razorpayAuthorizeUrl(config: RazorpayOAuthConfig, input: { redirectUri: string; state: string }): string {
  return `${AUTH}/authorize?${new URLSearchParams({ client_id: config.clientId, response_type: "code", redirect_uri: input.redirectUri, scope: "read_write", state: input.state })}`
}

export async function exchangeRazorpayCode(config: RazorpayOAuthConfig, input: { code: string; redirectUri: string }): Promise<RazorpayTokens> {
  const json = await post("/token", {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "authorization_code",
    redirect_uri: input.redirectUri,
    code: input.code,
    mode: config.mode,
  })
  return readTokens(json, config)
}

/** Both tokens are replaced: the old refresh token stops working, so the answer must be saved. */
export async function refreshRazorpayTokens(config: RazorpayOAuthConfig, refreshToken: string, accountId: string): Promise<RazorpayTokens> {
  const json = await post("/token", { client_id: config.clientId, client_secret: config.clientSecret, grant_type: "refresh_token", refresh_token: refreshToken })
  return readTokens(json, config, accountId)
}

export async function revokeRazorpayToken(config: RazorpayOAuthConfig, accessToken: string): Promise<void> {
  await post("/revoke", { client_id: config.clientId, client_secret: config.clientSecret, token_type_hint: "access_token", token: accessToken })
}

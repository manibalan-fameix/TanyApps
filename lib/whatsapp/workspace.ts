import { createHmac } from "node:crypto"

/** Links an authenticated product business to its explicitly configured messaging workspace. */
export function messagingWorkspace(dealerId: string, env = process.env) {
  const origin = env.TANY_MESSAGING_API_URL
  const secret = env.MESSAGING_SERVICE_SECRET
  if (!origin || !secret || secret.length < 32) return null
  const bindings: unknown = JSON.parse(env.TANY_MESSAGING_BUSINESS_BINDINGS || "{}")
  if (!bindings || typeof bindings !== "object" || Array.isArray(bindings)) return null
  const businessId = (bindings as Record<string, unknown>)[dealerId]
  if (typeof businessId !== "string" || !/^[a-zA-Z0-9_-]{1,1500}$/.test(businessId)) return null
  const url = new URL(origin)
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
    (url.protocol !== "https:" && !(env.NODE_ENV === "development" && local && url.protocol === "http:"))) {
    throw new Error("WhatsApp workspace URL is invalid.")
  }
  return { origin: url.origin, secret, businessId }
}

/** The service exchanges its single-use capability for a business-scoped HttpOnly session. */
export async function createWorkspaceLink(workspace: NonNullable<ReturnType<typeof messagingWorkspace>>) {
  const payload = Buffer.from(JSON.stringify({
    aud: "tany-messaging-v1",
    exp: Math.floor(Date.now() / 1000) + 120,
    scope: { kind: "business", businessId: workspace.businessId },
  })).toString("base64url")
  const signature = createHmac("sha256", workspace.secret).update(payload).digest("base64url")
  const response = await fetch(`${workspace.origin}/api/integration/v1/businesses/${encodeURIComponent(workspace.businessId)}/workspace`, {
    method: "POST",
    headers: { Authorization: `Bearer ${payload}.${signature}` },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error("WhatsApp workspace is unavailable. Please try again.")
  const result = await response.json() as { version?: number; data?: { path?: string } }
  if (result.version !== 1 || !/^\/api\/dashboard\/connect\?token=[a-f0-9]{64}$/.test(result.data?.path ?? "")) {
    throw new Error("WhatsApp workspace returned an invalid sign-in link.")
  }
  return new URL(result.data!.path!, workspace.origin).toString()
}

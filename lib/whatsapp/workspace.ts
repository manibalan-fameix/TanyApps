import { createHmac } from "node:crypto"

type Workspace = { origin: string; secret: string; businessId: string }

/** Links an authenticated product business to its explicitly configured messaging workspace. */
export function messagingWorkspace(dealerId: string, env = process.env): Workspace | null {
  if (!env.TANY_MESSAGING_API_URL || (env.MESSAGING_SERVICE_SECRET?.length ?? 0) < 32) return null
  const bindings: unknown = JSON.parse(env.TANY_MESSAGING_BUSINESS_BINDINGS || "{}")
  if (!bindings || typeof bindings !== "object" || Array.isArray(bindings)) return null
  return workspaceFor((bindings as Record<string, unknown>)[dealerId], env)
}

/** The messaging business whose WhatsApp number and approved Authentication template send vendors' one-time codes. */
export const signInCodeWorkspace = (env = process.env): Workspace | null => workspaceFor(env.WHATSAPP_OTP_BUSINESS_ID?.trim(), env)

function workspaceFor(businessId: unknown, env: NodeJS.ProcessEnv): Workspace | null {
  const origin = env.TANY_MESSAGING_API_URL
  const secret = env.MESSAGING_SERVICE_SECRET
  if (!origin || !secret || secret.length < 32) return null
  if (typeof businessId !== "string" || !/^[a-zA-Z0-9_-]{1,1500}$/.test(businessId)) return null
  const url = new URL(origin)
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
    (url.protocol !== "https:" && !(env.NODE_ENV === "development" && local && url.protocol === "http:"))) {
    throw new Error("WhatsApp workspace URL is invalid.")
  }
  return { origin: url.origin, secret, businessId }
}

/** Two-minute credential for one business on the messaging service. */
function credential(workspace: Workspace): string {
  const payload = Buffer.from(JSON.stringify({
    aud: "tany-messaging-v1",
    exp: Math.floor(Date.now() / 1000) + 120,
    scope: { kind: "business", businessId: workspace.businessId },
  })).toString("base64url")
  return `${payload}.${createHmac("sha256", workspace.secret).update(payload).digest("base64url")}`
}

/** Asks the messaging service to deliver a one-time code on WhatsApp. Answers null when sent, or a short reason for the log. */
export async function deliverSignInCode(workspace: Workspace, phone: string, code: string): Promise<string | null> {
  try {
    const response = await fetch(`${workspace.origin}/api/integration/v1/businesses/${encodeURIComponent(workspace.businessId)}/sign-in-code`, {
      method: "POST",
      headers: { Authorization: `Bearer ${credential(workspace)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    })
    const body = (await response.json().catch(() => null)) as { data?: { sent?: unknown }; error?: unknown } | null
    if (response.ok && body?.data?.sent === true) return null
    // Only the service's own fixed words (NO_AUTH_TEMPLATE, SEND_FAILED, ...), never free text.
    return `${response.status} ${typeof body?.error === "string" && /^[A-Z_]{3,40}$/.test(body.error) ? body.error : ""}`.trim()
  } catch {
    return "no_answer"
  }
}

export type VendorMessageResult =
  | { kind: "sent" }
  /** not_sent: nothing went out and it may be tried again. failed: refused. unknown: it may have arrived, so it must not be repeated. */
  | { kind: "not_sent" | "failed" | "unknown"; reason: string }

/** Asks the messaging service to send a vendor one approved account message from Tany's own number. */
export async function deliverVendorMessage(workspace: Workspace, phone: string, template: string, parameters: string[]): Promise<VendorMessageResult> {
  try {
    const response = await fetch(`${workspace.origin}/api/integration/v1/businesses/${encodeURIComponent(workspace.businessId)}/vendor-message`, {
      method: "POST",
      headers: { Authorization: `Bearer ${credential(workspace)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ phone, template, parameters }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    })
    const body = (await response.json().catch(() => null)) as { data?: { sent?: unknown }; error?: unknown } | null
    if (response.ok && body?.data?.sent === true) return { kind: "sent" }
    const word = typeof body?.error === "string" && /^[A-Z_]{3,40}$/.test(body.error) ? body.error : ""
    const reason = `${response.status} ${word}`.trim()
    // 404: the service is an older version without this address.
    if ([401, 403, 404, 405, 409].includes(response.status)) return { kind: "not_sent", reason }
    return { kind: response.status === 400 || word === "SEND_FAILED" ? "failed" : "unknown", reason }
  } catch {
    return { kind: "unknown", reason: "no_answer" }
  }
}

/** The service exchanges its single-use capability for a business-scoped HttpOnly session. */
export async function createWorkspaceLink(workspace: Workspace) {
  const response = await fetch(`${workspace.origin}/api/integration/v1/businesses/${encodeURIComponent(workspace.businessId)}/workspace`, {
    method: "POST",
    headers: { Authorization: `Bearer ${credential(workspace)}` },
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

export type SignInCodeSender = {
  ready: boolean
  /** Why no code can be sent: BUSINESS_INACTIVE, NOT_CONNECTED or NO_AUTH_TEMPLATE. */
  problem: string | null
  /** The messaging business whose number is used. It differs from ours when the service falls back to a shared sender. */
  sender: string | null
  template: { name: string; language: string } | null
  number: { name: string; phone: string; status: string; quality: string } | null
  last7Days: { sent: number; delivered: number; read: number; failed: number } | null
}
/** outdated: the service is running, but its version cannot report its sender yet. */
export type SenderAnswer = { ok: true; data: SignInCodeSender } | { ok: false; reason: "outdated" | "refused" | "no_answer" }

/** Which number and template send vendors' codes, and how recent ones were delivered. Sends nothing. */
export async function signInCodeSender(workspace: Workspace): Promise<SenderAnswer> {
  try {
    const response = await fetch(`${workspace.origin}/api/integration/v1/businesses/${encodeURIComponent(workspace.businessId)}/sign-in-code`, {
      headers: { Authorization: `Bearer ${credential(workspace)}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 404 || response.status === 405) return { ok: false, reason: "outdated" }
    if (response.status === 401) return { ok: false, reason: "refused" }
    const body = (await response.json().catch(() => null)) as { version?: unknown; data?: unknown } | null
    const data = response.ok && body?.version === 1 ? senderFrom(body.data) : null
    return data ? { ok: true, data } : { ok: false, reason: "no_answer" }
  } catch {
    return { ok: false, reason: "no_answer" }
  }
}

function senderFrom(value: unknown): SignInCodeSender | null {
  const record = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null)
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "")
  const count = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0)
  const d = record(value)
  if (typeof d?.ready !== "boolean") return null
  const [template, number, days] = [record(d.template), record(d.number), record(d.last7Days)]
  return {
    ready: d.ready,
    problem: text(d.problem) || null,
    sender: text(d.sender) || null,
    template: template && { name: text(template.name), language: text(template.language) },
    number: number && { name: text(number.name), phone: text(number.phone), status: text(number.status), quality: text(number.quality) },
    last7Days: days && { sent: count(days.sent), delivered: count(days.delivered), read: count(days.read), failed: count(days.failed) },
  }
}

/**
 * The calls Tany makes to Meta's Graph API. Adapted from the team's WhatsApp service (Embedded Signup and templates), with
 * timeouts on every call and sending results sorted into "safe to retry" and "do not retry".
 * Nothing here logs a token, a phone number or a message.
 */
import { type MetaAppConfig, graphUrl } from "./config"

const TIMEOUT_MS = 15_000
const SEND_TIMEOUT_MS = 8_000

export class MetaError extends Error {
  constructor(message: string, public code: number | null = null, public status = 0) {
    super(message)
    this.name = "MetaError"
  }
}

type GraphBody = { error?: { code?: unknown; message?: unknown; error_user_msg?: unknown } }

async function graph<T>(path: string, token: string, init: { method?: "GET" | "POST" | "DELETE"; body?: unknown } = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(graphUrl(path), {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new MetaError("Meta could not be reached.")
  }
  const body = (await response.json().catch(() => null)) as (T & GraphBody) | null
  if (!response.ok || !body || body.error) {
    const code = typeof body?.error?.code === "number" ? body.error.code : null
    // Only the message Meta writes for people, with anything long enough to be a token removed.
    const said = typeof body?.error?.error_user_msg === "string" ? body.error.error_user_msg : typeof body?.error?.message === "string" ? body.error.message : ""
    throw new MetaError(said.replace(/[A-Za-z0-9_-]{40,}/g, "…").slice(0, 300) || "Meta could not complete the request.", code, response.status)
  }
  return body
}

const numericId = (value: unknown): string => (typeof value === "string" && /^\d{1,40}$/.test(value) ? value : "")

// ---------- connecting ----------

export async function exchangeSignupCode(app: MetaAppConfig, code: string): Promise<string> {
  const url = new URL(graphUrl("oauth/access_token"))
  url.searchParams.set("client_id", app.appId)
  url.searchParams.set("client_secret", app.appSecret)
  url.searchParams.set("code", code)
  let response: Response
  try {
    response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new MetaError("Meta could not be reached.")
  }
  const body = (await response.json().catch(() => null)) as { access_token?: unknown } | null
  if (!response.ok || typeof body?.access_token !== "string" || !body.access_token) throw new MetaError("Meta could not complete the sign-up.", null, response.status)
  return body.access_token
}

export type TokenInfo = { appId: string; valid: boolean; scopes: string[]; wabaIds: string[] }

/** Asks Meta what a signup token is: which app it belongs to and which WhatsApp accounts it was granted. */
export async function inspectToken(app: MetaAppConfig, token: string): Promise<TokenInfo> {
  const body = await graph<{ data?: Record<string, unknown> }>(`debug_token?input_token=${encodeURIComponent(token)}`, `${app.appId}|${app.appSecret}`)
  const data = body.data ?? {}
  const granular = Array.isArray(data.granular_scopes) ? (data.granular_scopes as { scope?: unknown; target_ids?: unknown }[]) : []
  const management = granular.find((g) => g.scope === "whatsapp_business_management")
  return {
    appId: typeof data.app_id === "string" ? data.app_id : "",
    valid: data.is_valid === true,
    scopes: Array.isArray(data.scopes) ? data.scopes.filter((s): s is string => typeof s === "string") : [],
    wabaIds: Array.isArray(management?.target_ids) ? management.target_ids.map(numericId).filter(Boolean) : [],
  }
}

/** `registered`: the number already works with Meta's Cloud API. */
export type MetaPhone = { id: string; displayPhone: string; verifiedName: string; registered: boolean }

export async function listPhoneNumbers(wabaId: string, token: string): Promise<MetaPhone[]> {
  const body = await graph<{ data?: { id?: unknown; display_phone_number?: unknown; verified_name?: unknown; platform_type?: unknown }[] }>(
    `${encodeURIComponent(wabaId)}/phone_numbers?fields=id,display_phone_number,verified_name,platform_type&limit=100`,
    token,
  )
  return (body.data ?? []).flatMap((p) =>
    numericId(p.id) && typeof p.display_phone_number === "string"
      ? [{ id: numericId(p.id), displayPhone: p.display_phone_number, verifiedName: typeof p.verified_name === "string" ? p.verified_name : "", registered: p.platform_type === "CLOUD_API" }]
      : [],
  )
}

/** The number has a two-step verification PIN that Tany does not know. */
export const PIN_MISMATCH = 133005
/** Turns a number on for the Cloud API. The PIN becomes its two-step verification PIN. */
export const registerPhone = (phoneNumberId: string, token: string, pin: string) =>
  graph(`${encodeURIComponent(phoneNumberId)}/register`, token, { method: "POST", body: { messaging_product: "whatsapp", pin } })

export const subscribeApp = (wabaId: string, token: string, webhook: { url: string; verifyToken: string } | null) =>
  graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, token, { method: "POST", ...(webhook ? { body: { override_callback_uri: webhook.url, verify_token: webhook.verifyToken } } : {}) })
export const unsubscribeApp = (wabaId: string, token: string) => graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, token, { method: "DELETE" })

// ---------- templates ----------

export type MetaTemplate = { id: string; status: string; category: string; reason: string }

const asTemplate = (t: { id?: unknown; status?: unknown; category?: unknown; rejected_reason?: unknown }): MetaTemplate => ({
  id: typeof t.id === "string" ? t.id : "",
  status: typeof t.status === "string" ? t.status : "",
  category: typeof t.category === "string" ? t.category : "",
  reason: typeof t.rejected_reason === "string" && t.rejected_reason !== "NONE" ? t.rejected_reason : "",
})

export async function createUtilityTemplate(wabaId: string, token: string, input: { name: string; language: string; body: string; examples: string[] }): Promise<MetaTemplate> {
  return asTemplate(
    await graph(`${encodeURIComponent(wabaId)}/message_templates`, token, {
      method: "POST",
      body: { name: input.name, language: input.language, category: "UTILITY", components: [{ type: "BODY", text: input.body, example: { body_text: [input.examples] } }] },
    }),
  )
}

/** A business's own template, with heading, footer and buttons (lib/whatsapp/template-model.ts builds `components`). */
export async function createTemplate(wabaId: string, token: string, input: { name: string; language: string; category: "utility" | "marketing"; components: Record<string, unknown>[] }): Promise<MetaTemplate> {
  return asTemplate(
    await graph(`${encodeURIComponent(wabaId)}/message_templates`, token, {
      method: "POST",
      body: { name: input.name, language: input.language, category: input.category.toUpperCase(), components: input.components },
    }),
  )
}

/**
 * The business's own sign-in code template, in Meta's fixed Authentication form: Meta writes the words ("<code> is your
 * verification code. For your security, do not share this code."), adds the expiry line and a "Copy code" button. Meta charges
 * the business's account for each code, at its Authentication rate.
 */
export async function createAuthTemplate(wabaId: string, token: string, input: { name: string; language: string; expiresMinutes: number }): Promise<MetaTemplate> {
  return asTemplate(
    await graph(`${encodeURIComponent(wabaId)}/message_templates`, token, {
      method: "POST",
      body: {
        name: input.name,
        language: input.language,
        category: "AUTHENTICATION",
        components: [
          { type: "BODY", add_security_recommendation: true },
          { type: "FOOTER", code_expiration_minutes: input.expiresMinutes },
          { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: "Copy code" }] },
        ],
      },
    }),
  )
}

/**
 * Meta's template library in one language (what WhatsApp Manager lists under Template library). The library is the same for
 * every account, so any connected business's token reads it. Raw entries; lib/whatsapp/meta-library.ts reads them.
 */
export async function fetchTemplateLibrary(token: string, language: string): Promise<unknown[]> {
  const items: unknown[] = []
  let after = ""
  for (let page = 0; page < 10; page++) {
    const body = await graph<{ data?: unknown[]; paging?: { next?: string; cursors?: { after?: string } } }>(
      `message_template_library?language=${encodeURIComponent(language)}&limit=500${after ? `&after=${encodeURIComponent(after)}` : ""}`,
      token,
    )
    items.push(...(body.data ?? []))
    after = body.paging?.next ? (body.paging.cursors?.after ?? "") : ""
    if (!after) break
  }
  return items
}

/** Adds a library template to the account exactly as Meta wrote it. Meta approves it straight away; only button links are ours. */
export async function createTemplateFromLibrary(
  wabaId: string,
  token: string,
  input: { name: string; language: string; libraryName: string; buttonInputs: Record<string, unknown>[] },
): Promise<MetaTemplate> {
  return asTemplate(
    await graph(`${encodeURIComponent(wabaId)}/message_templates`, token, {
      method: "POST",
      body: {
        name: input.name,
        language: input.language,
        category: "UTILITY",
        library_template_name: input.libraryName,
        ...(input.buttonInputs.length ? { library_template_button_inputs: input.buttonInputs } : {}),
      },
    }),
  )
}

/** Sends a rejected or paused template back for review with new wording. Meta keeps its name and language. */
export async function editTemplate(templateId: string, token: string, input: { category: "utility" | "marketing"; components: Record<string, unknown>[] }): Promise<void> {
  await graph(encodeURIComponent(templateId), token, { method: "POST", body: { category: input.category.toUpperCase(), components: input.components } })
}

/** Removes a template from the account. Meta deletes every language of the name when no id is given, so the id is always sent. */
export async function deleteTemplate(wabaId: string, token: string, name: string, templateId: string): Promise<void> {
  await graph(`${encodeURIComponent(wabaId)}/message_templates?name=${encodeURIComponent(name)}&hsm_id=${encodeURIComponent(templateId)}`, token, { method: "DELETE" })
}

/** A template already on the account (for example after reconnecting), matched by name and language, with its body. */
export async function findTemplate(wabaId: string, token: string, name: string, language: string): Promise<(MetaTemplate & { body: string }) | null> {
  const body = await graph<{ data?: Record<string, unknown>[] }>(
    `${encodeURIComponent(wabaId)}/message_templates?name=${encodeURIComponent(name)}&fields=id,name,language,status,category,rejected_reason,components&limit=20`,
    token,
  )
  const match = (body.data ?? []).find((t) => t.name === name && t.language === language)
  if (!match) return null
  const components = Array.isArray(match.components) ? (match.components as { type?: unknown; text?: unknown }[]) : []
  const text = components.find((c) => c.type === "BODY")?.text
  return { ...asTemplate(match), body: typeof text === "string" ? text : "" }
}

export async function getTemplate(templateId: string, token: string): Promise<MetaTemplate> {
  return asTemplate(await graph(`${encodeURIComponent(templateId)}?fields=id,status,category,rejected_reason`, token))
}

// ---------- sending ----------

export type SendResult =
  | { kind: "sent"; messageId: string }
  /** Meta refused for now. Nothing was sent, so trying again later is safe. */
  | { kind: "retry"; code: number | null }
  /** Meta refused. Nothing was sent. `account` means every message from this business would be refused. */
  | { kind: "failed"; code: number | null; account: boolean }
  /** It may or may not have been sent. Never retry automatically. */
  | { kind: "unknown" }

/** Rate and throughput limits. */
const TEMPORARY_CODES = new Set([4, 80007, 130429, 131048, 131056])
/** Token, permission, billing, lock and registration problems: they affect the whole account. */
export const ACCOUNT_CODES = new Set([3, 10, 190, 200, 368, 131031, 131042, 131045, 133010])

export function classifySend(status: number, body: { messages?: { id?: unknown }[]; error?: { code?: unknown } } | null): SendResult {
  const id = body?.messages?.[0]?.id
  if (status >= 200 && status < 300) return typeof id === "string" && id ? { kind: "sent", messageId: id } : { kind: "unknown" }
  // A server error can happen after Meta has accepted the message.
  if (status >= 500) return { kind: "unknown" }
  const code = typeof body?.error?.code === "number" ? body.error.code : null
  if (status === 429 || (code !== null && TEMPORARY_CODES.has(code))) return { kind: "retry", code }
  return { kind: "failed", code, account: status === 401 || (code !== null && ACCOUNT_CODES.has(code)) }
}

async function send(phoneNumberId: string, token: string, payload: Record<string, unknown>): Promise<SendResult> {
  try {
    const response = await fetch(graphUrl(`${encodeURIComponent(phoneNumberId)}/messages`), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
      cache: "no-store",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    return classifySend(response.status, await response.json().catch(() => null))
  } catch {
    return { kind: "unknown" }
  }
}

export function sendTemplate(phoneNumberId: string, token: string, to: string, template: { name: string; language: string; parameters: string[] }): Promise<SendResult> {
  return send(phoneNumberId, token, {
    to: to.replace(/^\+/, ""),
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language },
      // A template without values takes no components: an empty body list is refused.
      ...(template.parameters.length ? { components: [{ type: "body", parameters: template.parameters.map((text) => ({ type: "text", text })) }] } : {}),
    },
  })
}

/** A sign-in code with the business's Authentication template. The code goes in the body and in the "Copy code" button. */
export function sendAuthCode(phoneNumberId: string, token: string, to: string, template: { name: string; language: string; code: string }): Promise<SendResult> {
  return send(phoneNumberId, token, {
    to: to.replace(/^\+/, ""),
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language },
      components: [
        { type: "body", parameters: [{ type: "text", text: template.code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: template.code }] },
      ],
    },
  })
}

/** Free text. Meta allows it only within 24 hours of the customer's last message, so use it only to answer one. */
export function sendTextReply(phoneNumberId: string, token: string, to: string, body: string): Promise<SendResult> {
  return send(phoneNumberId, token, { to: to.replace(/^\+/, ""), type: "text", text: { preview_url: false, body } })
}

export type ReplyButton = { id: string; title: string }
export type ListRow = { id: string; title: string; description?: string }

/** Up to three tap-to-answer buttons under a message. Only as an answer within 24 hours of the customer's message. */
export function sendButtons(phoneNumberId: string, token: string, to: string, body: string, buttons: ReplyButton[]): Promise<SendResult> {
  return send(phoneNumberId, token, {
    to: to.replace(/^\+/, ""),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })) },
    },
  })
}

/** A menu of up to ten choices behind one button. Only as an answer within 24 hours of the customer's message. */
export function sendList(phoneNumberId: string, token: string, to: string, body: string, button: string, rows: ListRow[]): Promise<SendResult> {
  return send(phoneNumberId, token, {
    to: to.replace(/^\+/, ""),
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body.slice(0, 1024) },
      action: {
        button: button.slice(0, 20),
        sections: [{ title: "Choose one", rows: rows.slice(0, 10).map((r) => ({ id: r.id.slice(0, 200), title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }],
      },
    },
  })
}

/** Turns on the "typing..." dots and marks the customer's message read, so they see the shop is answering. Best effort. */
export async function markRead(phoneNumberId: string, token: string, messageId: string): Promise<void> {
  try {
    await fetch(graphUrl(`${encodeURIComponent(phoneNumberId)}/messages`), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: messageId, typing_indicator: { type: "text" } }),
      cache: "no-store",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
  } catch {
    // Only a courtesy.
  }
}

// ---------- media ----------

/** Media a customer sent stays with Meta. Their download address only works with the token, so the file is fetched through Tany. */
export const MAX_MEDIA_BYTES = 16 * 1024 * 1024

export async function downloadMedia(mediaId: string, token: string): Promise<{ body: ReadableStream<Uint8Array>; type: string; size: number | null } | null> {
  const info = await graph<{ url?: unknown; mime_type?: unknown; file_size?: unknown }>(encodeURIComponent(mediaId), token)
  if (typeof info.url !== "string") return null
  const url = new URL(info.url)
  // Only Meta's own file hosts get the token.
  if (url.protocol !== "https:" || !/(^|\.)(fbsbx\.com|facebook\.com|whatsapp\.net)$/.test(url.hostname)) return null
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) })
  if (!response.ok || !response.body) return null
  const size = Number(response.headers.get("content-length") ?? info.file_size)
  if (Number.isFinite(size) && size > MAX_MEDIA_BYTES) return null
  return { body: response.body, type: typeof info.mime_type === "string" ? info.mime_type : response.headers.get("content-type") ?? "application/octet-stream", size: Number.isFinite(size) ? size : null }
}

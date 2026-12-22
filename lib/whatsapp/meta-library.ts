/**
 * Meta's WhatsApp template library: the ready-made templates WhatsApp Manager lists under Message templates → Template library.
 * Meta wrote and pre-approved them, so a business that adds one as it is gets it approved straight away, with no review; only the
 * values in {{n}} and the button links change. Pure, so the browser and the server share it. Loading lives in meta-library-server.ts.
 */
import type { TemplateButton, TemplateDraft } from "./template-model"
import { TEMPLATE_LANGUAGES } from "./template-model"

export type LibraryButton = { type: string; text: string; url?: string; phoneNumber?: string }

export type MetaLibraryTemplate = {
  /** Meta's id for this language of the template. */
  id: string
  /** Meta's library name, the same in every language (`delivery_update_1`). */
  name: string
  language: string
  category: "utility" | "authentication"
  topic: string
  usecase: string
  industry: string[]
  header: string
  headerParams: string[]
  body: string
  /** Meta's sample value for each {{n}} in the body. */
  bodyParams: string[]
  footer: string
  buttons: LibraryButton[]
  /** Meta marks a few as offered only to some accounts. */
  restricted: boolean
}

const text = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "")
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)) : [])

/** One entry of Meta's `message_template_library` answer, or null when it is not a template Tany can show. */
export function parseLibraryTemplate(raw: unknown): MetaLibraryTemplate | null {
  if (!raw || typeof raw !== "object") return null
  const t = raw as Record<string, unknown>
  const name = text(t.name, 512)
  const body = text(t.body, 1100)
  const category = t.category === "UTILITY" ? "utility" : t.category === "AUTHENTICATION" ? "authentication" : null
  if (!name || !body || !category || !text(t.language, 10)) return null
  const buttons = Array.isArray(t.buttons)
    ? t.buttons.flatMap((b): LibraryButton[] => {
        if (!b || typeof b !== "object") return []
        const x = b as Record<string, unknown>
        const type = text(x.type, 40)
        if (!type) return []
        return [{ type, text: text(x.text, 40), ...(x.url ? { url: text(x.url, 400) } : {}), ...(x.phone_number ? { phoneNumber: text(x.phone_number, 20) } : {}) }]
      })
    : []
  return {
    id: text(t.id, 40),
    name,
    language: text(t.language, 10),
    category,
    topic: text(t.topic, 60),
    usecase: text(t.usecase, 60),
    industry: texts(t.industry),
    header: text(t.header, 100),
    headerParams: texts(t.header_params),
    body,
    bodyParams: texts(t.body_params),
    footer: text(t.footer, 100),
    buttons,
    restricted: texts(t.attributes).includes("ACCESS_RESTRICTED"),
  }
}

/** The languages Tany's templates use, in the order the picker shows them. Meta has more; these are the ones Tany can send. */
export const LIBRARY_LANGUAGES = TEMPLATE_LANGUAGES
export const DEFAULT_LIBRARY_LANGUAGE = "en_US"
export const isLibraryLanguage = (code: string) => LIBRARY_LANGUAGES.some((l) => l.code === code)

// Meta's own words for the topics, as WhatsApp Manager shows them.
const TOPIC_LABEL: Record<string, string> = {
  AI_AGENTS: "AI agents",
  LEGAL_REGULATORY_COMPLIANCE: "Legal/regulatory compliance",
  GROUP_INVITE_LINK: "Group invitation link",
}
export function topicLabel(topic: string): string {
  if (TOPIC_LABEL[topic]) return TOPIC_LABEL[topic]
  const words = topic.toLowerCase().replace(/_/g, " ")
  return words ? words[0].toUpperCase() + words.slice(1) : "Other"
}

// Use cases whose code is misspelt at Meta or reads oddly when turned into words.
const USECASE_LABEL: Record<string, string> = {
  APPOINTMENT_SCHEDULEING: "Appointment scheduling",
  RESCHEDULEING_REQUEST: "Rescheduling request",
  EVENT_RSVP_CONFIRMATON: "Event RSVP confirmation",
  DIRECT_AI_AGENT: "Direct AI agent",
  ORDER_OR_TRANSACTION_CANCEL: "Order or transaction cancel",
}
export function usecaseLabel(usecase: string): string {
  return USECASE_LABEL[usecase] ?? topicLabel(usecase)
}

// Industries as WhatsApp Manager names them.
const INDUSTRY_LABEL: Record<string, string> = { E_COMMERCE: "E-commerce", FINANCIAL_SERVICES: "Financial services", TELECOMMUNICATION: "Telecommunication" }
export const industryLabel = (industry: string) => INDUSTRY_LABEL[industry] ?? topicLabel(industry)

export const LIBRARY_CATEGORY_LABEL = { utility: "Utility", authentication: "Authentication" } as const

const SUPPORTED_BUTTONS = new Set(["URL", "PHONE_NUMBER", "QUICK_REPLY"])
const BUTTON_WORD: Record<string, string> = { ORDER_DETAILS: "Review and pay", REQUEST_CONTACT_INFO: "Share contact info" }

/** Why a template cannot be customised into a draft, or null. */
export function customiseBlocker(t: MetaLibraryTemplate): string | null {
  if (t.category === "authentication") return "Authentication templates send one-time codes, which Tany does not send from your number."
  const odd = t.buttons.find((b) => !SUPPORTED_BUTTONS.has(b.type))
  if (odd) return `Its "${BUTTON_WORD[odd.type] ?? (odd.text || odd.type)}" button is not supported by Tany yet.`
  return null
}

/** Why a template cannot be added exactly as it is, or null. Adding as it is needs no review. */
export function addBlocker(t: MetaLibraryTemplate): string | null {
  const blocked = customiseBlocker(t)
  if (blocked) return blocked
  if (t.restricted) return "Meta offers this one only to some accounts."
  if (t.headerParams.length || /\{\{\d+\}\}/.test(t.header)) return "Its heading has a value that changes, which Tany cannot fill in yet. Customise it instead."
  return null
}

export const needsLink = (t: MetaLibraryTemplate) => t.buttons.some((b) => b.type === "URL")
export const needsPhone = (t: MetaLibraryTemplate) => t.buttons.some((b) => b.type === "PHONE_NUMBER")

const fill = (s: string, values: string[]) => s.replace(/\{\{(\d+)\}\}/g, (m, n) => values[Number(n) - 1] ?? m)

/** The library's buttons in Tany's form, with the business's own link and number in place of Meta's examples. */
export function libraryButtons(t: MetaLibraryTemplate, shop: { url: string; phone: string }): TemplateButton[] {
  return t.buttons.flatMap((b): TemplateButton[] =>
    b.type === "URL" ? [{ type: "URL", text: b.text, url: shop.url }]
      : b.type === "PHONE_NUMBER" ? [{ type: "PHONE_NUMBER", text: b.text, phoneNumber: shop.phone }]
        : b.type === "QUICK_REPLY" ? [{ type: "QUICK_REPLY", text: b.text }]
          : [])
}

/** A draft for Tany's editor from a library template. A changing heading value becomes its sample words. Customised drafts go to review. */
export function draftFromLibrary(t: MetaLibraryTemplate, shop: { url: string; phone: string }): TemplateDraft {
  return {
    name: t.name,
    category: "utility",
    language: t.language,
    content: { header: fill(t.header, t.headerParams), body: t.body, footer: t.footer, buttons: libraryButtons(t, shop), examples: t.bodyParams },
  }
}

/** A number in the form Meta's call buttons need: +91 for a plain ten-digit Indian number. */
export function callNumber(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "")
  if (!digits) return ""
  if (phone.trim().startsWith("+")) return `+${digits}`
  return digits.length === 10 ? `+91${digits}` : `+${digits}`
}

export const isWebLink = (url: string) => /^https:\/\/[^\s/$.?#][^\s]{2,}$/i.test(url.trim()) && url.trim().length <= 2000

/** Meta's `library_template_button_inputs`: one entry for each link or call button, in the template's order. */
export function libraryButtonInputs(t: MetaLibraryTemplate, shop: { url: string; phone: string }): Record<string, unknown>[] {
  return t.buttons.flatMap((b): Record<string, unknown>[] =>
    b.type === "URL" ? [{ type: "URL", url: { base_url: shop.url.trim() } }]
      : b.type === "PHONE_NUMBER" ? [{ type: "PHONE_NUMBER", phone_number: callNumber(shop.phone) }]
        : [])
}

/** Does this template match the words searched for? Meta searches the name, heading, body and footer. */
export function matchesSearch(t: MetaLibraryTemplate, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [t.name.replace(/_/g, " "), t.name, t.header, t.body, t.footer, topicLabel(t.topic)].some((s) => s.toLowerCase().includes(q))
}

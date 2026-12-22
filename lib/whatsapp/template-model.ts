/**
 * A business's own WhatsApp templates. The rules, languages and buttons are the team's (lib/tany-whatsapp/templates/model.ts), the
 * same ones the admin side and the team's WhatsApp service use; this file only fits them to how Tany stores a template (name,
 * category and language in columns, the rest in `content`) and adds the starters for each kind of business. Pure, so the editor in
 * the browser and the server share it.
 */
import type { WhatsAppTemplateContent } from "../db/schema/whatsapp"
import {
  type TemplateButton,
  type TemplateContent,
  type TemplateIssue,
  type TemplateStatus,
  limits,
  metaComponents as teamComponents,
  renderTemplateBody,
  templateLanguages,
  templateVariables,
  validateTemplate as teamValidate,
} from "../tany-whatsapp/templates/model"
import { type StarterTemplate, startersFor } from "../tany-whatsapp/templates/starters"

export type { StarterTemplate, TemplateButton, TemplateIssue, WhatsAppTemplateContent }
export { limits as TEMPLATE_LIMITS, templateLanguages as TEMPLATE_LANGUAGES, templateVariables }
export type TemplateCategory = TemplateContent["category"]
export type CustomTemplateStatus = TemplateStatus

export const isTemplateLanguage = (code: string) => templateLanguages.some((l) => l.code === code)
export const languageLabel = (code: string) => templateLanguages.find((l) => l.code === code)?.label ?? code

export const emptyContent = (): WhatsAppTemplateContent => ({ header: "", body: "", footer: "", buttons: [], examples: [] })

/** The body with each {{n}} replaced by its value, or left as it is when there is none. */
export const fillBody = (body: string, values: string[]) => renderTemplateBody(body, values)

/** A name Meta accepts, made from a title: "Diwali offer!" becomes "diwali_offer". */
export function templateNameFrom(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, limits.name)
}

export type TemplateDraft = { name: string; category: string; language: string; content: WhatsAppTemplateContent }

const asTeam = (draft: TemplateDraft): TemplateContent => ({
  ...draft.content,
  name: draft.name,
  category: draft.category as TemplateCategory,
  language: draft.language,
})

/** Meta's rules, as the team checks them. An empty list means it can be sent for review; only Meta decides whether it is approved. */
export function validateTemplate(draft: TemplateDraft): TemplateIssue[] {
  const issues = teamValidate(asTeam(draft))
  if (!isTemplateLanguage(draft.language) && !issues.some((i) => i.field === "language")) issues.push({ field: "language", message: "Choose a language." })
  return issues
}

/** Meta's `components` for a template, in the order Meta expects. */
export const metaComponents = (content: WhatsAppTemplateContent) => teamComponents({ ...content, name: "", category: "utility", language: "en" })

/** Tidies what the editor sent: trimmed text, no empty buttons, examples cut to the values used. */
export function cleanContent(content: WhatsAppTemplateContent): WhatsAppTemplateContent {
  const count = templateVariables(content.body).length
  return {
    header: content.header.trim(),
    body: content.body.trim(),
    footer: content.footer.trim(),
    buttons: content.buttons
      .filter((b) => b.text.trim())
      .map((b): TemplateButton =>
        b.type === "URL" ? { type: "URL", text: b.text.trim(), url: b.url.trim() }
          : b.type === "PHONE_NUMBER" ? { type: "PHONE_NUMBER", text: b.text.trim(), phoneNumber: b.phoneNumber.trim() }
            : { type: "QUICK_REPLY", text: b.text.trim() }),
    examples: Array.from({ length: count }, (_, i) => content.examples[i]?.trim() ?? ""),
  }
}

/** The team product whose starter templates fit a Tany business. Businesses without a team set (experts) start from scratch. */
export function starterProduct(industry: string): "eats" | "retail" | "motos" | null {
  if (industry === "restaurants") return "eats"
  if (industry === "retail") return "retail"
  if (industry === "motors" || industry === "motos") return "motos"
  return null
}

export const vendorStarters = (industry: string): StarterTemplate[] => {
  const product = starterProduct(industry)
  return product ? startersFor(product) : []
}

/**
 * A new draft from one of the team's starters. Website buttons get the shop's own link and call buttons its number, so the owner
 * only changes the words.
 */
export function draftFromStarter(starter: StarterTemplate, shop: { url: string; phone: string | null; name?: string }): TemplateDraft {
  return {
    name: starter.name,
    category: starter.category,
    language: "en",
    content: {
      header: "",
      body: starter.body,
      footer: "",
      // The starters' examples name the product ("Tany Retail"); the shop's own name reads better in Meta's review and the preview.
      examples: starter.examples.map((e) => (shop.name && /^Tany [A-Z]/.test(e) ? shop.name.slice(0, 60) : e)),
      buttons: starter.buttons.map((b): TemplateButton =>
        b.type === "URL" ? { ...b, url: b.url || shop.url } : b.type === "PHONE_NUMBER" ? { ...b, phoneNumber: b.phoneNumber || shop.phone || "" } : b),
    },
  }
}

import { z } from "zod"

import { SOURCES, type Source } from "../analytics/events"

export const TEMPLATES = ["spotlight", "frame", "grid"] as const
export type TemplateKey = (typeof TEMPLATES)[number]
export const TEMPLATE_LABEL: Record<TemplateKey, string> = { spotlight: "Big photo", frame: "Framed", grid: "Product grid" }

export const SIZES = {
  square: { label: "Square post", width: 1080, height: 1080 },
  portrait: { label: "Portrait post", width: 1080, height: 1350 },
  story: { label: "Status / Story", width: 1080, height: 1920 },
} as const
export type SizeKey = keyof typeof SIZES
export const SIZE_KEYS = Object.keys(SIZES) as SizeKey[]

export const TONES = ["brand", "light", "dark"] as const
export type ToneKey = (typeof TONES)[number]
export const TONE_LABEL: Record<ToneKey, string> = { brand: "Your colour", light: "Light", dark: "Dark" }

export const LANGUAGES = ["en", "ta"] as const
export type LanguageKey = (typeof LANGUAGES)[number]
export const LANGUAGE_LABEL: Record<LanguageKey, string> = { en: "English", ta: "தமிழ் (Tamil)" }

export const MAX_ITEMS = 4
export const MAX_CAPTION = 2000

export const campaignSchema = z.object({
  name: z.string().trim().min(2, "Give the campaign a name.").max(60),
  headline: z.string().trim().min(2, "Add a headline for the poster.").max(60),
  subline: z.string().trim().max(120).default(""),
  caption: z.string().trim().max(MAX_CAPTION).default(""),
  /** Ids of the listings shown, in order. */
  itemIds: z.array(z.string().uuid()).max(MAX_ITEMS, `Choose up to ${MAX_ITEMS}.`).default([]),
  couponCode: z.string().trim().toUpperCase().max(30).default(""),
  /** The owner's own picture for the poster. Empty uses the first listing's photo. */
  photoUrl: z.string().trim().max(600).default(""),
  template: z.enum(TEMPLATES).default("spotlight"),
  size: z.enum(["square", "portrait", "story"]).default("portrait"),
  tone: z.enum(TONES).default("brand"),
  showPrices: z.boolean().default(true),
  showQr: z.boolean().default(true),
})
export type CampaignContent = z.infer<typeof campaignSchema>

/** A saved row's content. A row that no longer fits the shape still opens, with the missing parts at their defaults. */
export function readContent(value: unknown, name: string): CampaignContent {
  const parsed = campaignSchema.safeParse(value)
  return parsed.success ? parsed.data : campaignSchema.parse({ name: name.slice(0, 60).padEnd(2, "·"), headline: name.slice(0, 60).padEnd(2, "·") })
}

export const CAMPAIGN_CODE_RE = /^[23456789abcdefghjkmnpqrstuvwxyz]{4,12}$/
export const campaignPath = (code: string) => `/s/${code}`

/** The channel a campaign visit or order came from; anything unknown is "other". */
export const readSource = (value: unknown): Source => ((SOURCES as readonly string[]).includes(value as string) ? (value as Source) : "other")

export type CaptionFacts = {
  businessName: string
  headline: string
  subline: string
  items: { name: string; price: string | null }[]
  offer: { code: string; text: string } | null
  /** "Order online", "Book a ride", ... in each language. */
  action: Record<LanguageKey, string>
}

const WORDS: Record<LanguageKey, { code: (c: string) => string }> = {
  en: { code: (c) => `Use code ${c}` },
  ta: { code: (c) => `கூப்பன் குறியீடு: ${c}` },
}

/** A starting caption built only from the business's own facts, for the owner to edit. The link is added when it is shared. */
export function starterCaption(f: CaptionFacts, language: LanguageKey): string {
  return [
    `✨ ${f.headline.trim()}`,
    f.subline.trim() || null,
    f.items.length ? "" : null,
    ...f.items.map((i) => `• ${i.name}${i.price ? ` — ${i.price}` : ""}`),
    f.offer ? "" : null,
    f.offer ? `🎁 ${f.offer.text}. ${WORDS[language].code(f.offer.code)}` : null,
    "",
    `📍 ${f.businessName}`,
    `👉 ${f.action[language]}:`,
  ]
    .filter((l) => l !== null)
    .join("\n")
    .slice(0, MAX_CAPTION)
}

export type CampaignResults = { visits: number; bySource: Partial<Record<Source, number>>; orders: number; revenue: number }
export const noResults = (): CampaignResults => ({ visits: 0, bySource: {}, orders: 0, revenue: 0 })

/** An order counts for a campaign once it is real: not waiting for payment and not cancelled. */
export const countsAsOrder = (status: string) => status !== "pending_payment" && status !== "cancelled"

/** Adds up visit counters and attributed orders into one line per campaign. */
export function summariseCampaigns(
  visits: { campaignId: string; source: string; visits: number }[],
  orders: { campaignId: string | null; status: string; total: number }[],
): Map<string, CampaignResults> {
  const out = new Map<string, CampaignResults>()
  const at = (id: string) => {
    let r = out.get(id)
    if (!r) out.set(id, (r = noResults()))
    return r
  }
  for (const v of visits) {
    const r = at(v.campaignId)
    const s = readSource(v.source)
    r.visits += v.visits
    r.bySource[s] = (r.bySource[s] ?? 0) + v.visits
  }
  for (const o of orders) {
    if (!o.campaignId || !countsAsOrder(o.status)) continue
    const r = at(o.campaignId)
    r.orders += 1
    r.revenue += o.total
  }
  return out
}

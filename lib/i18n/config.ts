/** The languages Tany is offered in. `label` is the language's name in its own script, as people look for it in a menu. */
export const LOCALES = ["en", "ta", "ml", "te", "kn", "hi"] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = "en"

export const LOCALE_NAMES: Record<Locale, { label: string; english: string }> = {
  en: { label: "English", english: "English" },
  ta: { label: "தமிழ்", english: "Tamil" },
  ml: { label: "മലയാളം", english: "Malayalam" },
  te: { label: "తెలుగు", english: "Telugu" },
  kn: { label: "ಕನ್ನಡ", english: "Kannada" },
  hi: { label: "हिन्दी", english: "Hindi" },
}

export const isLocale = (v: unknown): v is Locale => (LOCALES as readonly unknown[]).includes(v)

/** The customer's choice on a shop's site (TanyCabs already uses this cookie). */
export const STORE_LOCALE_COOKIE = "tany_lang"

export type StoreLanguages = { default: Locale; offered: Locale[] }

/**
 * A shop's language settings, kept in dealers.profile.languages. Nothing saved means every language is offered and English is
 * the default. The default is always one of the offered languages.
 */
export function readStoreLanguages(profile: unknown): StoreLanguages {
  const raw = (profile as { languages?: { default?: unknown; offered?: unknown } } | null | undefined)?.languages
  const picked = Array.isArray(raw?.offered) ? LOCALES.filter((l) => (raw.offered as unknown[]).includes(l)) : []
  const offered = picked.length ? picked : [...LOCALES]
  const fallback = offered.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : offered[0]!
  return { default: isLocale(raw?.default) && offered.includes(raw.default) ? raw.default : fallback, offered }
}

/** The language to show: the visitor's own choice if the shop offers it, otherwise the shop's default. */
export function pickLocale(choice: unknown, languages: StoreLanguages): Locale {
  return isLocale(choice) && languages.offered.includes(choice) ? choice : languages.default
}

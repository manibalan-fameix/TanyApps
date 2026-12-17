import type { Locale } from "./config.ts"

/** One language's text, keyed by the English sentence. */
export type Messages = Record<string, string>
export type Vars = Record<string, string | number>

export type Translator = {
  (english: string, vars?: Vars): string
  /** Singular or plural by count. All six languages split one / other the same way. `{n}` is the count. */
  n: (count: number, one: string, other: string, vars?: Vars) => string
  locale: Locale
}

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : text)

/** The English sentence is the key, so a missing translation shows English rather than a blank or a code. */
export function createTranslator(locale: Locale, messages: Messages): Translator {
  const t = ((english: string, vars?: Vars) => fill(Object.hasOwn(messages, english) ? messages[english]! : english, vars)) as Translator
  t.n = (count, one, other, vars) => t(count === 1 ? one : other, { n: count, ...vars })
  t.locale = locale
  return t
}

/** Marks English text defined away from where it is shown (lists of tabs, titles), so the coverage test finds it. Translate it with t() at the point of display. */
export const msg = <T extends string>(english: T): T => english

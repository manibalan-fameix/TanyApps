import type { Locale } from "../config.ts"
import type { Messages } from "../translate.ts"

/** Loaded one language at a time, so a page only ever carries the language it shows. */
const LOADERS: Record<Locale, () => Promise<Messages>> = {
  en: async () => ({}),
  ta: () => import("./ta.ts").then((m) => m.default),
  ml: () => import("./ml.ts").then((m) => m.default),
  te: () => import("./te.ts").then((m) => m.default),
  kn: () => import("./kn.ts").then((m) => m.default),
  hi: () => import("./hi.ts").then((m) => m.default),
}

export const loadMessages = (locale: Locale): Promise<Messages> => LOADERS[locale]()

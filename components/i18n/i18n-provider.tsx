"use client"

import { createContext, useContext, useMemo } from "react"

import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config"
import { type Messages, type Translator, createTranslator } from "@/lib/i18n/translate"

// Outside a provider (the dashboard's shop preview, for one) text stays English.
const I18nContext = createContext<Translator>(createTranslator(DEFAULT_LOCALE, {}))

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: React.ReactNode }) {
  const t = useMemo(() => createTranslator(locale, messages), [locale, messages])
  return <I18nContext.Provider value={t}>{children}</I18nContext.Provider>
}

export const useT = () => useContext(I18nContext)

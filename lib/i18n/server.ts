import { cache } from "react"
import { cookies, headers } from "next/headers"

import { getDealerBySlug } from "@/lib/tenant/dealer"
import { TENANT_HEADER } from "@/lib/tenant/host"
import { type Locale, STORE_LOCALE_COOKIE, pickLocale, readStoreLanguages } from "./config"
import { loadMessages } from "./messages"
import { createTranslator } from "./translate"

/** The language of the shop page being served: the visitor's choice, else the shop's default. Server components and actions only. */
export const storeLocale = cache(async (): Promise<Locale> => {
  const slug = (await headers()).get(TENANT_HEADER)
  const dealer = slug ? await getDealerBySlug(slug) : null
  return pickLocale((await cookies()).get(STORE_LOCALE_COOKIE)?.value, readStoreLanguages(dealer?.profile))
})

export const getStoreT = cache(async () => {
  const locale = await storeLocale()
  return createTranslator(locale, await loadMessages(locale))
})

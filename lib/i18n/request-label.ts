import { aOrAn } from "../verticals/terms.ts"
import type { Translator } from "./translate.ts"

/** "Request a dish". English needs "a" or "an" in front of the word; the other languages have no article. */
export const requestLabel = (t: Translator, item: string) => t("Request {item}", { item: t.locale === "en" ? aOrAn(item) : t(item) })

import { describe, expect, it } from "vitest"

import { LOCALES, pickLocale, readStoreLanguages } from "../lib/i18n/config.ts"
import { loadMessages } from "../lib/i18n/messages/index.ts"
import { createTranslator } from "../lib/i18n/translate.ts"
import { usedKeys } from "./i18n-keys.ts"

const used = [...usedKeys()]
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()

describe.each(LOCALES.filter((l) => l !== "en"))("%s text", (locale) => {
  it("translates every sentence the app uses, with nothing left over", async () => {
    const messages = await loadMessages(locale)
    expect(used.filter((k) => !messages[k])).toEqual([])
    expect(Object.keys(messages).filter((k) => !used.includes(k))).toEqual([])
  })

  it("keeps the same {placeholders} as the English", async () => {
    const wrong = Object.entries(await loadMessages(locale)).filter(([en, local]) => placeholders(en).join() !== placeholders(local).join())
    expect(wrong).toEqual([])
  })
})

describe("translator", () => {
  it("fills values and falls back to English", () => {
    const t = createTranslator("ta", { "Hello {name}": "வணக்கம் {name}" })
    expect(t("Hello {name}", { name: "Anu" })).toBe("வணக்கம் Anu")
    expect(t("Not translated yet")).toBe("Not translated yet")
    expect(t("constructor")).toBe("constructor")
  })

  it("picks singular or plural by count", () => {
    const t = createTranslator("en", {})
    expect(t.n(1, "{n} item", "{n} items")).toBe("1 item")
    expect(t.n(3, "{n} item", "{n} items")).toBe("3 items")
  })
})

describe("a shop's languages", () => {
  it("offers all six, in English, until the shop chooses", () => {
    expect(readStoreLanguages(null)).toEqual({ default: "en", offered: [...LOCALES] })
  })

  it("keeps the default among the offered languages and ignores unknown ones", () => {
    expect(readStoreLanguages({ languages: { default: "hi", offered: ["ta", "xx"] } })).toEqual({ default: "ta", offered: ["ta"] })
    expect(readStoreLanguages({ languages: { default: "ta", offered: ["en", "ta"] } })).toEqual({ default: "ta", offered: ["en", "ta"] })
  })

  it("uses the customer's choice only when the shop offers it", () => {
    const languages = readStoreLanguages({ languages: { default: "ta", offered: ["en", "ta"] } })
    expect(pickLocale("en", languages)).toBe("en")
    expect(pickLocale("hi", languages)).toBe("ta")
    expect(pickLocale(undefined, languages)).toBe("ta")
  })
})

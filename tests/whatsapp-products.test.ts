import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { PRODUCTS } from "../lib/products"
import { actionOptions, triggerOptions } from "../lib/tany-whatsapp/automations/model"
import { verticalRegistry } from "../lib/tany-whatsapp/automations/vertical-registry"
import { LIVE_PRODUCTS, TEAM_PRODUCTS } from "../lib/tany-whatsapp/products"
import { validateTemplate } from "../lib/tany-whatsapp/templates/model"
import { startersFor } from "../lib/tany-whatsapp/templates/starters"

const ROOT = path.resolve(__dirname, "..")
const walk = (dir: string, out: string[] = []): string[] => {
  for (const n of readdirSync(dir)) {
    const f = path.join(dir, n)
    if (statSync(f).isDirectory()) walk(f, out)
    else if (/\.(ts|tsx)$/.test(n)) out.push(f)
  }
  return out
}

describe("WhatsApp products in the super admin", () => {
  it("lists the same 12 products as Tany, live ones first, each with a logo", () => {
    expect(TEAM_PRODUCTS.map((p) => `tany${p.id}`).sort()).toEqual(PRODUCTS.map((p) => p.key).sort())
    expect(TEAM_PRODUCTS.slice(0, 3).map((p) => p.id).sort()).toEqual([...LIVE_PRODUCTS].sort())
    for (const p of TEAM_PRODUCTS) expect(statSync(path.join(ROOT, `public/brand/tany${p.id}-icon.svg`)).isFile()).toBe(true)
  })

  it("every live product has templates and recipes that point at them, with known triggers and actions", () => {
    for (const id of LIVE_PRODUCTS) {
      const keys = startersFor(id).map((s) => s.key)
      expect(keys.length).toBeGreaterThan(0)
      for (const r of verticalRegistry[id].recipes) {
        expect(keys).toContain(r.suggestedTemplate)
        expect(triggerOptions[r.trigger.type]).toBeTruthy()
      }
      expect(verticalRegistry[id].automationActions.every((a) => actionOptions[a])).toBe(true)
    }
  })

  it("starter templates pass the team's template rules", () => {
    const problems = LIVE_PRODUCTS.flatMap((id) =>
      startersFor(id).flatMap((s) =>
        validateTemplate({ ...s, language: "en", header: "", footer: "", buttons: s.buttons.map((b) => (b.type === "URL" ? { ...b, url: "https://example.com" } : b)) }).map((i) => `${s.key}: ${JSON.stringify(i)}`),
      ),
    )
    expect(problems).toEqual([])
  })

  it("only the guarded totals file can reach the team database", () => {
    const files = ["app", "components", "lib"].flatMap((d) => walk(path.join(ROOT, d)))
    const users = files.filter((f) => /tany-whatsapp\/team-db|from "\.\/team-db"/.test(readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f))
    expect(users).toEqual(["lib/super/whatsapp-totals.ts"])
  })

  it("never asks the team database for anything that identifies a business or a customer", () => {
    const source = readFileSync(path.join(ROOT, "lib/super/whatsapp-totals.ts"), "utf8")
    expect(source).not.toMatch(/\bb\.name\b|display_name|display_phone|waba_id|profile_name|phone_enc|wa_id|\bpayload\b|\bm\.body\b|\br\.data\b|select\s+\*/)
    // The business id is used to join and to spot test set-ups, and is never one of the columns handed back.
    expect(source).not.toMatch(/legacy_business_id\s+as\b/)
    const outer = source.slice(source.indexOf("select product, kind, connection,"), source.indexOf("from each_business"))
    expect(outer).not.toMatch(/legacy_business_id|\bb\./)
  })
})

// Migrations already applied to production are immutable. drizzle/applied-migrations.json records each one's SHA-256;
// this suite fails if any of them is altered, removed, renamed or reordered, and only accepts new migrations that are
// appended after the last applied one with a later journal time. Pure file checks: no database is touched.
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { checkMigrationIntegrity } from "../scripts/migrations-manifest.ts"

const read = (p: string) => readFileSync(p, "utf8")

describe("applied migrations are immutable", () => {
  const manifest = JSON.parse(read("drizzle/applied-migrations.json")) as { applied: { idx: number; tag: string; sha256: string }[] }
  const journal = JSON.parse(read("drizzle/meta/_journal.json")) as { entries: { idx: number; tag: string; when: number }[] }
  const files = readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort()

  it("the manifest is complete and in order", () => {
    expect(manifest.applied.length).toBeGreaterThanOrEqual(54)
    expect(manifest.applied.map((a) => a.idx)).toEqual(manifest.applied.map((_, i) => i))
  })

  it("the repository passes the integrity check", () => {
    const problems = checkMigrationIntegrity({
      manifest: manifest.applied,
      journal: journal.entries,
      files,
      hashOf: (tag) => (existsSync(`drizzle/${tag}.sql`) ? createHash("sha256").update(readFileSync(`drizzle/${tag}.sql`)).digest("hex") : null),
    })
    expect(problems).toEqual([])
  })
})

describe("the integrity check itself", () => {
  const applied = [
    { idx: 0, tag: "0000_a", sha256: "h0" },
    { idx: 1, tag: "0001_b", sha256: "h1" },
  ]
  const journal = [
    { idx: 0, tag: "0000_a", when: 10 },
    { idx: 1, tag: "0001_b", when: 20 },
  ]
  const hashes: Record<string, string | null> = { "0000_a": "h0", "0001_b": "h1", "0002_c": "h2" }
  const run = (o: Partial<Parameters<typeof checkMigrationIntegrity>[0]> = {}) =>
    checkMigrationIntegrity({ manifest: applied, journal, files: ["0000_a.sql", "0001_b.sql"], hashOf: (t) => hashes[t] ?? null, ...o })

  it("accepts an unchanged history", () => expect(run()).toEqual([]))
  it("rejects an altered applied migration", () => expect(run({ hashOf: (t) => (t === "0001_b" ? "edited" : hashes[t]) }).join()).toMatch(/0001_b.*changed/))
  it("rejects a missing applied migration", () => {
    expect(run({ files: ["0000_a.sql"], hashOf: (t) => (t === "0001_b" ? null : hashes[t]) }).join()).toMatch(/0001_b.*missing/)
  })
  it("rejects an applied migration removed from the journal", () => expect(run({ journal: [journal[0]] }).join()).toMatch(/journal/))
  it("rejects a reordered or renamed applied migration", () => {
    expect(run({ journal: [journal[0], { idx: 1, tag: "0001_renamed", when: 20 }] }).join()).toMatch(/0001_b/)
  })
  it("accepts a valid new migration appended after the applied ones", () => {
    expect(run({ journal: [...journal, { idx: 2, tag: "0002_c", when: 30 }], files: ["0000_a.sql", "0001_b.sql", "0002_c.sql"] })).toEqual([])
  })
  it("rejects a new migration whose time is not after the last applied one", () => {
    expect(run({ journal: [...journal, { idx: 2, tag: "0002_c", when: 15 }], files: ["0000_a.sql", "0001_b.sql", "0002_c.sql"] }).join()).toMatch(/later/)
  })
})

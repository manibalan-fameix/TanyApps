// The record of migrations already applied to production (drizzle/applied-migrations.json) and its integrity check.
//
//   node scripts/migrations-manifest.ts check        run the same check CI runs (tests/migration-integrity.test.ts)
//   node scripts/migrations-manifest.ts add <tag>    after <tag> has been applied to production, record its SHA-256
//
// Rules: an applied migration is never edited, renamed, reordered or deleted; a fix is always a NEW migration.
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs"

type Applied = { idx: number; tag: string; sha256: string }
type JournalEntry = { idx: number; tag: string; when: number }

/** Returns human-readable problems; an empty list means the history is intact. */
export function checkMigrationIntegrity(o: { manifest: Applied[]; journal: JournalEntry[]; files: string[]; hashOf: (tag: string) => string | null }): string[] {
  const problems: string[] = []
  for (const a of o.manifest) {
    const j = o.journal[a.idx]
    if (!j || j.tag !== a.tag) problems.push(`applied migration ${a.tag} is no longer at position ${a.idx} in the journal (renamed, reordered or removed)`)
    const h = o.hashOf(a.tag)
    if (h === null || !o.files.includes(`${a.tag}.sql`)) problems.push(`applied migration ${a.tag} is missing`)
    else if (h !== a.sha256) problems.push(`applied migration ${a.tag} has changed (its SHA-256 no longer matches production's)`)
  }
  const last = o.manifest.length ? o.journal.find((j) => j.tag === o.manifest[o.manifest.length - 1].tag) : undefined
  for (const j of o.journal.slice(o.manifest.length)) {
    if (j.idx !== o.journal.indexOf(j)) problems.push(`new migration ${j.tag} has a gap or duplicate index`)
    if (last && j.when <= last.when) problems.push(`new migration ${j.tag} must have a later journal time than the last applied migration`)
    if (!o.files.includes(`${j.tag}.sql`)) problems.push(`new migration ${j.tag} has no SQL file`)
  }
  return problems
}

const load = () => ({
  doc: JSON.parse(readFileSync("drizzle/applied-migrations.json", "utf8")) as { applied: Applied[] } & Record<string, unknown>,
  journal: (JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: JournalEntry[] }).entries,
  files: readdirSync("drizzle").filter((f) => f.endsWith(".sql")),
})
const hashOf = (tag: string) => (existsSync(`drizzle/${tag}.sql`) ? createHash("sha256").update(readFileSync(`drizzle/${tag}.sql`)).digest("hex") : null)

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, tag] = process.argv.slice(2)
  const { doc, journal, files } = load()
  if (cmd === "check") {
    const p = checkMigrationIntegrity({ manifest: doc.applied, journal, files, hashOf })
    console.log(p.length ? p.join("\n") : `ok: ${doc.applied.length} applied migrations intact`)
    process.exit(p.length ? 1 : 0)
  } else if (cmd === "add" && tag) {
    const j = journal.find((e) => e.tag === tag)
    if (!j) throw new Error(`${tag} is not in the journal`)
    if (j.idx !== doc.applied.length) throw new Error(`${tag} is not the next migration (expected index ${doc.applied.length})`)
    const h = hashOf(tag)
    if (!h) throw new Error(`drizzle/${tag}.sql not found`)
    doc.applied.push({ idx: j.idx, tag, sha256: h })
    writeFileSync("drizzle/applied-migrations.json", JSON.stringify(doc, null, 2) + "\n")
    console.log(`recorded ${tag} (${h.slice(0, 12)})`)
  } else {
    console.log("usage: node scripts/migrations-manifest.ts check | add <tag>")
    process.exit(2)
  }
}

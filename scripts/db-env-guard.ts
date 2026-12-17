// Refuses to let a local database command run against anything but the database it is meant for.
//
//   node --env-file-if-exists=.env.local scripts/db-env-guard.ts development
//
// Wired in front of every package script that reads .env.local (db:migrate, db:seed, db:seed-restaurant,
// db:import-variants, seed:photos, worker). Three independent checks, all of which must pass:
//   1. the server says so   the database carries the comment `tany:environment=<expected>` (only its owner can set it:
//                           COMMENT ON DATABASE <name> IS 'tany:environment=development'); production has no such marker
//   2. not a known prod     the host is not listed in TANY_PRODUCTION_DB_HOSTS (set in the developer's shell)
//   3. not marked prod      a database marked production is always refused, whatever was expected
// It prints only the host and the environment, never a credential.
import { createRequire } from "node:module"

const expected = process.argv[2]
if (!expected || !["development", "staging"].includes(expected)) {
  console.error("usage: db-env-guard.ts development|staging")
  process.exit(2)
}
const url = process.env.DATABASE_URL
if (!url) {
  console.error("db-env-guard: DATABASE_URL is not set. Nothing was run.")
  process.exit(1)
}
const host = new URL(url).hostname.toLowerCase()
const fail = (why: string): never => {
  console.error(`db-env-guard: REFUSED for ${host}: ${why}. Nothing was run.`)
  process.exit(1)
}

const denied = (process.env.TANY_PRODUCTION_DB_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
if (denied.includes(host)) fail("the host is listed in TANY_PRODUCTION_DB_HOSTS")

const pg = createRequire(import.meta.url)("pg")
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 20_000, statement_timeout: 20_000 })
let marker: string | null = null
try {
  await client.connect()
  const r = await client.query("SELECT shobj_description(oid, 'pg_database') AS c FROM pg_database WHERE datname = current_database()")
  marker = r.rows[0]?.c ?? null
} catch (error) {
  fail(`could not read the environment marker (${error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/g, "***") : "error"})`)
} finally {
  await client.end().catch(() => {})
}
const env = /tany:environment=([a-z]+)/.exec(marker ?? "")?.[1]
if (env === "production") fail("the database is marked production")
if (env !== expected) fail(env ? `the database is marked ${env}, expected ${expected}` : `the database has no tany:environment marker (expected ${expected})`)
console.log(`db-env-guard: ok, ${host} is marked ${env}.`)

// Fails if a build would ship secrets inside the Worker (Stage 5, risk R1). Run after `opennextjs-cloudflare build`.
//   1. `.open-next/cloudflare/next-env.mjs` (OpenNext copies .env* files into it) may hold only public names.
//   2. No private key, live payment key, Resend key or database password may appear anywhere in `.open-next`.
//   3. With SECRETS_FILE=<path to a KEY=value file>, none of its values (12+ characters) may appear in `.open-next` either.
// Prints names and file paths only, never a value.
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { copy } from "../lib/copy.ts"

const OUT = resolve(process.argv[2] ?? ".open-next")
const PUBLIC_NAME = /^NEXT_PUBLIC_/
// A public support address can also be an operator identity. This exception is value-specific:
// private operator addresses and credentials that happen to equal an email must still be detected.
const OPERATOR_EMAIL_NAMES = new Set(["SUPER_ADMIN_EMAILS", "CABS_ALLOWED_EMAILS", "STAGING_OWNER_EMAIL"])
const PATTERNS: [string, RegExp][] = [
  ["private key", /-----BEGIN (?:RSA |EC |)PRIVATE KEY-----/],
  ["live Razorpay key", /rzp_live_[A-Za-z0-9]{8,}/],
  ["Resend key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ["Neon password", /postgres(?:ql)?:\/\/[^:/\s"'`]+:[^@\s"'`]{8,}@[^/\s"'`]*neon\.tech/],
]

const problems: string[] = []

const env = (await import(pathToFileURL(join(OUT, "cloudflare/next-env.mjs")).href)) as Record<string, Record<string, string>>
for (const [mode, vars] of Object.entries(env)) {
  for (const name of Object.keys(vars ?? {})) if (!PUBLIC_NAME.test(name)) problems.push(`next-env.mjs (${mode}) contains ${name}`)
}

const files: string[] = []
const walk = (dir: string) => {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    const s = statSync(p)
    if (s.isDirectory()) walk(p)
    else if (s.size < 64 * 1024 * 1024) files.push(p)
  }
}
walk(OUT)

const values: [string, string][] = []
if (process.env.SECRETS_FILE) {
  for (const line of readFileSync(process.env.SECRETS_FILE, "utf8").split("\n")) {
    const m = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/)
    if (!m || PUBLIC_NAME.test(m[1])) continue
    const v = m[2].trim().replace(/^(['"])(.*)\1$/, "$2")
    if (OPERATOR_EMAIL_NAMES.has(m[1]) && v === copy.brand.contactEmail) continue
    if (v.length >= 12) values.push([m[1], v])
  }
}

for (const file of files) {
  const text = readFileSync(file, "latin1")
  const rel = file.slice(OUT.length + 1)
  for (const [label, re] of PATTERNS) if (re.test(text)) problems.push(`${rel}: ${label}`)
  for (const [name, v] of values) if (text.includes(v)) problems.push(`${rel}: value of ${name}`)
}

if (problems.length) {
  console.error(`check-bundle-secrets: FAILED (${problems.length})\n  ` + problems.join("\n  "))
  process.exit(1)
}
console.log(`check-bundle-secrets: ok (${files.length} files${values.length ? `, ${values.length} values from SECRETS_FILE` : ""})`)

import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { expect, it } from "vitest"
import { copy } from "../lib/copy"

it("distinguishes the published support identity from private identities and credential values", () => {
  const dir = mkdtempSync(join(tmpdir(), "tany-bundle-scan-"))
  try {
    const out = join(dir, "bundle")
    mkdirSync(join(out, "cloudflare"), { recursive: true })
    writeFileSync(join(out, "cloudflare/next-env.mjs"), "export const production = {}")
    const file = join(dir, "secrets.env")
    const scan = (name: string, value: string) => {
      writeFileSync(file, `${name}=${value}\n`)
      writeFileSync(join(out, "page.html"), value)
      return spawnSync(process.execPath, [resolve("scripts/check-bundle-secrets.ts"), out], { encoding: "utf8", env: { ...process.env, SECRETS_FILE: file } })
    }
    expect(scan("SUPER_ADMIN_EMAILS", copy.brand.contactEmail).status).toBe(0)
    const privateEmail = "private-fixture@example.invalid"
    const privateResult = scan("SUPER_ADMIN_EMAILS", privateEmail)
    expect(privateResult.status).toBe(1)
    expect(privateResult.stderr).not.toContain(privateEmail)
    // Even the public email must be caught if used as a credential value.
    expect(scan("AUTH_SECRET", copy.brand.contactEmail).status).toBe(1)
    writeFileSync(join(out, "cloudflare/next-env.mjs"), 'export const production = { SUPER_ADMIN_EMAILS: "public-identity" }')
    expect(scan("SUPER_ADMIN_EMAILS", copy.brand.contactEmail).status).toBe(1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

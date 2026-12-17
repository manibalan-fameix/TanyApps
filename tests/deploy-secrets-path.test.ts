import { spawnSync } from "node:child_process"
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { plan } from "../lib/deploy/guard"

it("checks the built bundle for secrets before any app upload", () => {
  for (const target of ["staging", "production"] as const) {
    const steps = plan(target, "app")
    expect(steps.indexOf("node scripts/check-bundle-secrets.ts")).toBe(steps.indexOf("opennextjs-cloudflare build") + 1)
    expect(steps.at(-1)).toMatch(/^opennextjs-cloudflare deploy/)
  }
})

it("predeploy checks the external staging file, including mode guards, without printing values", () => {
  const root = mkdtempSync(join(tmpdir(), "tany-deploy-path-"))
  try {
    const repo = join(root, "checkout")
    const bin = join(root, "bin")
    mkdirSync(join(repo, "scripts"), { recursive: true })
    mkdirSync(bin)
    copyFileSync("scripts/predeploy-check.sh", join(repo, "scripts/predeploy-check.sh"))
    writeFileSync(join(repo, "wrangler.jsonc"), '{"ROOT_DOMAIN": "tanystaging.in", "FIREBASE_PROJECT_ID": "production-fixture"}')
    // Isolate configuration validation: these stand in for source checks and a clean fixture checkout.
    writeFileSync(join(bin, "pnpm"), "#!/bin/sh\nexit 0\n")
    writeFileSync(join(bin, "git"), '#!/bin/sh\nif [ "$1" = remote ]; then echo https://github.com/manibalan-fameix/TanyApps.git; fi\n')
    for (const name of ["pnpm", "git"]) chmodSync(join(bin, name), 0o700)
    const file = join(root, "external staging.env")
    const marker = "SYNTHETIC_SECRET_DO_NOT_LOG"
    const keys = "AUTH_SECRET ENCRYPTION_KEY BLIND_INDEX_KEY CRON_SECRET TRACKER_SECRET R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_PRIVATE_BUCKET RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET CLOUDFLARE_ZONE_ID FIREBASE_API_KEY FIREBASE_PROJECT_ID FIREBASE_APP_ID".split(" ")
    const config = [...keys.map(key => `${key}=${marker}-${key}`), "DATABASE_URL=postgres://test@ep-test.neon.tech/staging", `RAZORPAY_KEY_ID=rzp_test_${marker}`].join("\n")
    const run = () => spawnSync("bash", [join(repo, "scripts/predeploy-check.sh"), "staging"], {
      encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TANY_DEPLOY_SECRETS_FILE: file },
    })
    writeFileSync(file, config)
    const valid = run()
    expect(valid.status, valid.stdout + valid.stderr).toBe(0)
    expect(valid.stdout + valid.stderr).not.toContain(marker)
    writeFileSync(file, config.replace("rzp_test_", "rzp_live_"))
    const invalid = run()
    expect(invalid.status).toBe(1)
    expect(invalid.stderr).toContain("not a test key")
    expect(invalid.stdout + invalid.stderr).not.toContain(marker)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

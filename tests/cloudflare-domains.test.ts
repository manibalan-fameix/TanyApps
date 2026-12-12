// Shop subdomains must attach to the Worker of the environment they belong to. A hard-coded "tanyapps" once attached
// staging shops (<slug>.tanystaging.in) to the production Worker.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { mapDealerSubdomain } from "../lib/cloudflare/domains"

const saved = { ...process.env }
beforeEach(() => {
  Object.assign(process.env, { ROOT_DOMAIN: "tanystaging.in", CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_ZONE_ID: "z" })
})
afterEach(() => {
  process.env = { ...saved }
  vi.unstubAllGlobals()
})

describe("mapDealerSubdomain", () => {
  it("attaches the shop to this environment's Worker", async () => {
    process.env.WORKER_NAME = "tanyapps-staging"
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    expect(await mapDealerSubdomain("demo")).toEqual({ ok: true })
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body).toMatchObject({ hostname: "demo.tanystaging.in", service: "tanyapps-staging" })
  })

  it("does nothing, rather than guess the production Worker, when WORKER_NAME is missing", async () => {
    delete process.env.WORKER_NAME
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    expect(await mapDealerSubdomain("demo")).toMatchObject({ ok: false, skipped: true })
    expect(fetch).not.toHaveBeenCalled()
  })
})

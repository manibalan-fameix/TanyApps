// admin.<root> is the Tany team's address: it serves the super admin and its sign-in, and nothing else.
import { NextRequest } from "next/server"
import { beforeAll, describe, expect, it } from "vitest"

import { proxy } from "../proxy"
import { classifyHost, isValidSlug } from "../lib/tenant/host"

describe("the super admin address", () => {
  beforeAll(() => {
    process.env.ROOT_DOMAIN = "tanystaging.in"
  })
  const open = async (path: string, host = "admin.tanystaging.in") => {
    const response = await proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }))
    return { status: response.status, to: response.headers.get("location")?.replace(`https://${host}`, "") ?? null }
  }

  it("is recognised on each root, and no business can claim the name", () => {
    expect(classifyHost("admin.tanystaging.in", "tanystaging.in")).toEqual({ kind: "super" })
    expect(classifyHost("admin.staging.localhost:3001", "staging.localhost:3001")).toEqual({ kind: "super" })
    expect(classifyHost("admin.localhost:3000", "localhost:3000")).toEqual({ kind: "super" })
    expect(classifyHost("app.tanystaging.in", "tanystaging.in")).toEqual({ kind: "admin" })
    expect(classifyHost("admin.shop.tanystaging.in", "tanystaging.in").kind).toBe("invalid")
    expect(isValidSlug("admin")).toBe(false)
  })
  it("opens the super admin and its sign-in", async () => {
    expect(await open("/")).toEqual({ status: 307, to: "/super" })
    expect(await open("/login")).toEqual({ status: 307, to: "/super/login" })
    for (const path of ["/super", "/super/login", "/super/whatsapp", "/api/auth/session"]) expect((await open(path)).status, path).toBe(200)
  })
  it("serves no business, shop or webhook pages", async () => {
    for (const path of ["/dashboard", "/orders", "/settings/business", "/superfluous", "/sites/demo", "/api/webhooks/whatsapp", "/api/t/chat", "/api/upload-x"])
      expect((await open(path)).status, path).toBe(404)
  })
  it("leaves the business owners' address as it was", async () => {
    expect((await open("/dashboard", "app.tanystaging.in")).status).toBe(200)
    expect((await open("/super", "app.tanystaging.in")).status).toBe(200)
  })
})

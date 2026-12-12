import { createHmac } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"

import { createWorkspaceLink, messagingWorkspace } from "../lib/whatsapp/workspace"

const env = {
  NODE_ENV: "development" as const,
  TANY_MESSAGING_API_URL: "http://localhost:3002",
  MESSAGING_SERVICE_SECRET: "workspace-integration-test-secret-1234567890",
  TANY_MESSAGING_BUSINESS_BINDINGS: JSON.stringify({ seller: "sellershypermarket" }),
}

afterEach(() => vi.unstubAllGlobals())

describe("product to WhatsApp workspace access", () => {
  it("requires an explicit mapping for the authenticated business", () => {
    expect(messagingWorkspace("foreign", env)).toBeNull()
    expect(messagingWorkspace("seller", { ...env, MESSAGING_SERVICE_SECRET: "" })).toBeNull()
    expect(messagingWorkspace("seller", env)?.businessId).toBe("sellershypermarket")
  })

  it("allows local HTTP only during development", () => {
    expect(() => messagingWorkspace("seller", { ...env, NODE_ENV: "production" })).toThrow()
    expect(() => messagingWorkspace("seller", { ...env, TANY_MESSAGING_API_URL: "http://example.com" })).toThrow()
    expect(messagingWorkspace("seller", { ...env, NODE_ENV: "production", TANY_MESSAGING_API_URL: "https://messaging.example.com" })).toBeTruthy()
  })

  it("signs a short-lived assertion for the selected business and exchanges it server-side", async () => {
    const path = `/api/dashboard/connect?token=${"a".repeat(64)}`
    const fetcher = vi.fn(async () => Response.json({ version: 1, data: { path } }))
    vi.stubGlobal("fetch", fetcher)
    const workspace = messagingWorkspace("seller", env)!
    expect(await createWorkspaceLink(workspace)).toBe(`http://localhost:3002${path}`)
    const [url, request] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain("/businesses/sellershypermarket/workspace")
    expect(request.method).toBe("POST")
    expect(request.cache).toBe("no-store")
    const bearer = (request.headers as Record<string, string>).Authorization.slice(7)
    const [payload, signature] = bearer.split(".")
    expect(signature).toBe(createHmac("sha256", env.MESSAGING_SERVICE_SECRET).update(payload).digest("base64url"))
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString())
    expect(claims.aud).toBe("tany-messaging-v1")
    expect(claims.scope).toEqual({ kind: "business", businessId: "sellershypermarket" })
    expect(claims.exp * 1000 - Date.now()).toBeGreaterThan(115_000)
    expect(claims.exp * 1000 - Date.now()).toBeLessThanOrEqual(120_000)
  })

  it("rejects service errors and unexpected redirects", async () => {
    const workspace = messagingWorkspace("seller", env)!
    vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }))
    await expect(createWorkspaceLink(workspace)).rejects.toThrow("unavailable")
    vi.stubGlobal("fetch", async () => Response.json({ version: 1, data: { path: "https://foreign.example.com" } }))
    await expect(createWorkspaceLink(workspace)).rejects.toThrow("invalid sign-in link")
  })
})

// Who may change a business's WhatsApp settings: its owner and nobody else.
import { beforeEach, describe, expect, it, vi } from "vitest"

let session: { dealer: { id: string }; owner: boolean; userId: string } | null = null
const changes = vi.hoisted(() => ({
  connectWhatsApp: vi.fn(async () => {}),
  disconnectWhatsApp: vi.fn(async () => {}),
  refreshTemplates: vi.fn(async () => {}),
  resumeSending: vi.fn(async () => {}),
  setUpdatesEnabled: vi.fn(async () => {}),
  setUpdateEnabled: vi.fn(async () => {}),
}))
const audit = vi.hoisted(() => vi.fn(async () => {}))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("../lib/core/guards", () => ({ industrySession: async () => session }))
vi.mock("../lib/core/rate-limit", () => ({ rateLimit: async () => true }))
vi.mock("../lib/core/audit", () => ({ audit }))
vi.mock("../lib/db/scoped", () => ({ scopedDb: () => ({}) }))
vi.mock("../lib/whatsapp/connect", () => ({ ...changes, ConnectError: class extends Error {} }))

const actions = () => import("../app/(admin)/(shell)/whatsapp/actions")
const attempts = async () => {
  const a = await actions()
  return Promise.all([
    a.connectAction({ code: "signup-code-123", dealerId: "someone-else" }),
    a.disconnectAction(),
    a.refreshTemplatesAction(),
    a.resumeAction(),
    a.setUpdatesAction(true),
    a.setUpdateAction("ready", false),
  ])
}
const made = () => Object.values(changes).flatMap((fn) => fn.mock.calls as unknown[][])

describe("WhatsApp settings permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session = null
  })

  it.each([
    ["someone signed out", null],
    ["staff", { dealer: { id: "mine" }, owner: false, userId: "u2" }],
  ])("refuses every change by %s", async (_who, who) => {
    session = who
    const results = await attempts()
    expect(results.map((r) => r.ok)).toEqual([false, false, false, false, false, false])
    expect(made()).toHaveLength(0)
    expect(audit).not.toHaveBeenCalled()
  })

  it("lets the owner change only the business they are signed in to, and records each change", async () => {
    session = { dealer: { id: "mine" }, owner: true, userId: "u1" }
    const results = await attempts()
    expect(results.every((r) => r.ok)).toBe(true)
    expect(made()).toHaveLength(6)
    expect(made().every((args) => args[0] === "mine")).toBe(true)
    expect(audit).toHaveBeenCalledTimes(6)
  })
})

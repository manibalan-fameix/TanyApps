import { beforeEach, describe, expect, it, vi } from "vitest"

const ctx = vi.hoisted(() => ({ current: {} as unknown }))
const update = vi.hoisted(() => vi.fn())
const scoped = vi.hoisted(() => vi.fn())
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/context", () => ({ getDealerContext: async () => ctx.current }))
vi.mock("@/lib/db/scoped", () => ({ scopedDb: (id: string) => (scoped(id), { leads: { update } }) }))

import { setLeadStatus } from "@/app/(admin)/(shell)/leads/actions"
import { leadSource, leadStatus } from "@/lib/db/schema/enums"
import { LEAD_SOURCE_LABEL, LEAD_STAGES } from "@/lib/leads/labels"

const ID = "33333333-3333-4333-8333-333333333333"
const signedIn = (industry = "motors") => ({ status: "ok", dealerInDb: true, dealer: { id: "dealer-a", industry } })

describe("changing a lead's status", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ctx.current = signedIn()
    update.mockReturnValue({ returning: async () => [{ id: ID }] })
  })

  it("saves it for the signed-in dealer", async () => {
    expect(await setLeadStatus(ID, "contacted")).toEqual({ ok: true })
    expect(scoped).toHaveBeenCalledWith("dealer-a")
    expect(update.mock.calls[0][0]).toEqual({ status: "contacted" })
  })

  it("says so when the lead is not this dealer's", async () => {
    update.mockReturnValue({ returning: async () => [] })
    expect(await setLeadStatus(ID, "won")).toEqual({ ok: false, error: "Lead not found." })
  })

  it("refuses strangers, other products and made-up values", async () => {
    expect((await setLeadStatus(ID, "deleted")).ok).toBe(false)
    expect((await setLeadStatus("x", "won")).ok).toBe(false)
    ctx.current = signedIn("retail")
    expect((await setLeadStatus(ID, "won")).ok).toBe(false)
    ctx.current = { status: "anonymous" }
    expect((await setLeadStatus(ID, "won")).ok).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it("has a name for every status and type the database knows", () => {
    expect([...LEAD_STAGES]).toEqual(leadStatus.enumValues)
    expect(Object.keys(LEAD_SOURCE_LABEL).sort()).toEqual([...leadSource.enumValues].sort())
  })
})

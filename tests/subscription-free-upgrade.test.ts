// An upgrade from the free plan must survive a lost webhook: the subscription is recorded when the payment method is authorised,
// and the first charge (from the webhook or the daily reconcile job) switches the plan. The database and Razorpay are stubbed.
import { beforeEach, describe, expect, it, vi } from "vitest"

type Row = {
  id: string
  slug: string
  plan: string
  billingCycle: string
  trialEndsAt: Date | null
  paidThrough: Date | null
  subscriptionId: string | null
  subscriptionStatus: string | null
  nextPlan: string | null
  nextBillingCycle: string | null
  nextPlanStartsAt: Date | null
  cancelRequestedAt: Date | null
}

let row: Row
const cancelled: string[] = []

vi.mock("../lib/tenant/billing", () => ({
  getDealerBilling: async (id: string) => (id === row.id ? { ...row } : null),
  updateDealerBilling: async (_id: string, update: Partial<Row>) => {
    row = { ...row, ...update }
  },
  advancePaidThrough: async (_id: string, to: Date) => {
    if (!row.paidThrough || row.paidThrough < to) row = { ...row, paidThrough: to }
  },
}))
vi.mock("../lib/billing/razorpay", () => ({
  cancelSubscription: async (id: string) => {
    cancelled.push(id)
  },
}))

const { applySubscription } = await import("../lib/billing/service")

const DEALER = "00000000-0000-4000-8000-000000000001"
const END = Math.floor(Date.now() / 1000) + 30 * 86_400
const sub = (id: string, status: string, current_end: number | null = null) => ({
  id,
  status,
  current_end,
  notes: { dealer_id: DEALER, plan: "starter", cycle: "monthly" },
})

beforeEach(() => {
  cancelled.length = 0
  row = {
    id: DEALER,
    slug: "free-upgrade-test",
    plan: "free",
    billingCycle: "monthly",
    trialEndsAt: null,
    paidThrough: null,
    subscriptionId: null,
    subscriptionStatus: null,
    nextPlan: null,
    nextBillingCycle: null,
    nextPlanStartsAt: null,
    cancelRequestedAt: null,
  }
})

describe("upgrading from the free plan", () => {
  it("records an authorised but uncharged subscription without unlocking the plan", async () => {
    const r = await applySubscription(sub("sub_a", "authenticated"), DEALER)
    expect(r.applied).toBe(false)
    expect(row.plan).toBe("free")
    expect(row.subscriptionId).toBe("sub_a")
    expect(row.subscriptionStatus).toBe("authenticated")
  })

  it("switches the plan on the first charge of the recorded subscription", async () => {
    await applySubscription(sub("sub_a", "authenticated"), DEALER)
    const r = await applySubscription(sub("sub_a", "active", END), DEALER) // webhook, or the reconcile job asking Razorpay
    expect(r.applied).toBe(true)
    expect(row.plan).toBe("starter")
    expect(row.billingCycle).toBe("monthly")
    expect(row.subscriptionStatus).toBe("active")
    expect(row.paidThrough?.getTime()).toBe(END * 1000)
  })

  it("still switches when the charged event arrives without the authorised one", async () => {
    const r = await applySubscription(sub("sub_a", "active", END))
    expect(r.applied).toBe(true)
    expect(row.plan).toBe("starter")
    expect(row.subscriptionId).toBe("sub_a")
  })

  it("a second checkout from free stops the first, never-charged one", async () => {
    await applySubscription(sub("sub_a", "authenticated"), DEALER)
    await applySubscription(sub("sub_b", "authenticated"), DEALER)
    expect(row.subscriptionId).toBe("sub_b")
    expect(cancelled).toEqual(["sub_a"])
  })

  it("a cancelled subscription's late charge does not switch the plan", async () => {
    row = { ...row, subscriptionId: "sub_a", subscriptionStatus: "cancelled" }
    await applySubscription(sub("sub_a", "active", END), DEALER)
    expect(row.plan).toBe("free")
  })
})

"use client"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  BILLING_CYCLES,
  PLANS,
  SIGNUP_PLAN_KEYS,
  yearlyMonthsFor,
  planLimitLabel,
  priceFor,
  type BillingCycle,
  type SignupPlanKey,
} from "@/lib/plans"
import { getVertical } from "@/lib/verticals"
import { cn } from "@/lib/utils"

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`

export function PlanPicker({
  plan,
  cycle,
  onPlan,
  onCycle,
  industry = "motors",
  paidOnly = false,
}: {
  plan: SignupPlanKey
  cycle: BillingCycle
  onPlan: (p: SignupPlanKey) => void
  onCycle: (c: BillingCycle) => void
  industry?: string
  /** Leaves out the free plan (an added branch is always paid for). */
  paidOnly?: boolean
}) {
  return (
    <>
      {plan === "free" ? null : (
        <Tabs value={cycle} onValueChange={(v) => onCycle(v as BillingCycle)}>
          <TabsList aria-label="Billing period" className="w-full">
            {BILLING_CYCLES.map((c) => (
              <TabsTrigger key={c} value={c}>
                {c === "monthly" ? "Monthly" : "Yearly · 1 month free"}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <div className="grid gap-3" role="radiogroup" aria-label="Plan">
        {SIGNUP_PLAN_KEYS.filter((k) => getVertical(industry).offeredPlans.includes(k) && !(paidOnly && k === "free")).map((key) => {
          const p = PLANS[key]
          const selected = plan === key
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onPlan(key)}
              className={cn(
                "flex items-center justify-between gap-4 rounded-lg border p-4 text-left",
                selected && "border-primary ring-2 ring-primary"
              )}
            >
              <span className="grid gap-0.5">
                <span className="font-semibold">{p.label}</span>
                <span className="text-sm text-muted-foreground">
                  {planLimitLabel(industry, key)}
                </span>
                {key === "free" ? (
                  <span className="text-xs text-success">
                    No card needed. Upgrade any time.
                  </span>
                ) : cycle === "yearly" ? (
                  <span className="text-xs text-success">
                    Pay for {yearlyMonthsFor(industry)} months, get 12
                  </span>
                ) : null}
              </span>
              <span className="text-right">
                <span className="block text-base font-semibold">
                  {key === "free" ? "₹0" : rupees(priceFor(industry, key, cycle))}
                </span>
                <span className="text-xs text-muted-foreground">
                  {key === "free"
                    ? "forever"
                    : `per ${cycle === "yearly" ? "year" : "month"}`}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}

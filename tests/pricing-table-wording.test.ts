import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PricingTable } from "@/components/billing/pricing-table"

const render = (industry: string) =>
  renderToStaticMarkup(
    createElement(PricingTable, {
      statusPlan: "free",
      status: { badge: "Free", tone: "muted", headline: "", lines: [] },
      cycle: "monthly",
      onCycle: () => {},
      currentPlan: "free",
      currentCycle: "monthly",
      hasPaymentMethod: false,
      cancelling: false,
      canManage: true,
      pending: false,
      onChoose: () => {},
      industry,
    })
  )

describe("plan wording per business", () => {
  it("a shop sees products, not cars", () => {
    const html = render("retail")
    expect(html).not.toMatch(/\bcars?\b|showroom/i)
    expect(html).toContain("Up to 100 products")
    expect(html).toContain("Up to 1,000 products")
    expect(html).toContain("Try Tany with your first products")
    expect(html).not.toContain('data-testid="plan-scale"')
  })
  it("a restaurant sees menu items, not cars", () => {
    const html = render("restaurants")
    expect(html).not.toMatch(/\bcars?\b|showroom/i)
    expect(html).toContain("Up to 50 menu items")
  })
  it("a car dealer keeps the car plans", () => {
    const html = render("motors")
    expect(html).toContain("Up to 25 cars live at once")
    expect(html).toContain('data-testid="plan-per-car-starter"')
  })
})

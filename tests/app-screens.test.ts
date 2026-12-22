import { describe, expect, it } from "vitest"

import { ADMIN_NAV } from "@/components/admin/nav-config"
import { isTaskScreen, parentScreen, tabRoots, visit } from "@/components/app/screens"

const eats = ADMIN_NAV.restaurants
const cabs = ADMIN_NAV.cabs

describe("phone app screens", () => {
  it("shows the tabs on tab screens and lists, for every product", () => {
    for (const nav of Object.values(ADMIN_NAV)) for (const url of tabRoots(nav)) expect(isTaskScreen(url, nav), url).toBe(false)
    expect(isTaskScreen("/customers", eats)).toBe(false)
    expect(isTaskScreen("/settings", eats)).toBe(false)
  })

  it("gives forms, settings and single records the whole screen", () => {
    for (const url of ["/menu/new", "/menu/abc", "/orders/abc", "/settings/business", "/customers/999"]) expect(isTaskScreen(url, eats), url).toBe(true)
    // "New booking" is in the menu, and is still a form.
    expect(isTaskScreen("/cabs/bookings/new", cabs)).toBe(true)
  })

  it("goes back to the closest list when there is no earlier screen", () => {
    expect(parentScreen("/orders/abc", eats)).toBe("/orders")
    expect(parentScreen("/settings/business", eats)).toBe("/settings")
    expect(parentScreen("/cabs/settings", cabs)).toBe("/settings")
    expect(parentScreen("/customers", eats)).toBe("/more")
  })

  it("drops a screen from the history when it is left backwards", () => {
    const at = ["/dashboard", "/orders", "/orders/abc"].reduce(visit, [])
    expect(at).toHaveLength(3)
    expect(visit(at, "/orders")).toEqual(["/dashboard", "/orders"])
    expect(visit(at, "/orders/abc")).toBe(at)
  })
})

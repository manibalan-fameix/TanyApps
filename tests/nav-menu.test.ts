import { describe, expect, it } from "vitest"

import { ADMIN_NAV, adminNav, isPlaceholderPath } from "@/components/admin/nav-config"
import { currentMenuUrl, type MenuBlock } from "@/components/admin/nav-menu"
import { superMenu, superNav } from "@/components/super/nav-config"

const urls = (menu: MenuBlock[]) => menu.flat().flatMap((e) => (e.pages ? e.pages.map((p) => p.url) : [e.url!]))

describe("left menu", () => {
  const menus = [
    ...Object.entries(ADMIN_NAV).map(([k, nav]) => [k, nav.menu, nav.groups.flatMap((g) => g.items.map((i) => i.url))] as const),
    ["online expert", adminNav("experts", true).menu, adminNav("experts", true).groups.flatMap((g) => g.items.map((i) => i.url))] as const,
    ["super admin", superMenu, superNav.map((i) => i.url)] as const,
  ]

  it.each(menus)("%s: every page is in the menu once, in a dozen rows or fewer", (_name, menu, pages) => {
    expect(urls(menu).sort()).toEqual([...pages].sort())
    expect(menu.flat().length).toBeLessThanOrEqual(12)
  })

  it("marks the closest page, including pages that are not in the menu", () => {
    expect(currentMenuUrl(ADMIN_NAV.restaurants.menu, "/orders/abc")).toBe("/orders")
    expect(currentMenuUrl(ADMIN_NAV.cabs.menu, "/cabs/bookings/new")).toBe("/cabs/bookings/new")
    expect(currentMenuUrl(ADMIN_NAV.cabs.menu, "/cabs/settings")).toBe("/cabs/settings")
    expect(currentMenuUrl(superMenu, "/super/unknown")).toBeUndefined()
  })

  it("leaves out pages that have no screen yet", () => {
    for (const url of ["/cars/sold", "/leads/pipeline", "/transfers", "/help", "/settings/account", "/settings/notifications"]) {
      expect(urls(ADMIN_NAV.motors.menu), url).not.toContain(url)
      expect(isPlaceholderPath(url), url).toBe(false)
    }
  })

  it("turns a row with one page into that page", () => {
    const bookings = adminNav("experts", true).menu.flat().find((e) => e.url === "/orders")
    expect(bookings?.title).toBe("Bookings")
    expect(bookings?.pages).toBeUndefined()
  })
})

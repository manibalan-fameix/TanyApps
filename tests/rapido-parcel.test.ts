import { describe, expect, it } from "vitest"

import { rapidoParcelUrl } from "../lib/core/geo/links"

describe("rapidoParcelUrl", () => {
  it("opens Parcel with the drop at the pin", () => {
    expect(rapidoParcelUrl({ lat: 13.085, lng: 80.2101 })).toBe("rapido://home_c2c_local?lat=13.085&lng=80.2101")
  })
  it("opens Parcel without a drop when the order has no pin", () => {
    expect(rapidoParcelUrl(null)).toBe("rapido://home_c2c_local")
  })
})

import { describe, expect, it } from "vitest"

import { GUIDE_LIMITS, menuItemSchema } from "@/lib/restaurant/menu"
import { copyGuide, guideDraft, guideFrom, guideSources } from "@/lib/restaurant/service-guide"

const item = { name: "Cat grooming", price: 999 }

describe("the details page of a service", () => {
  it("is left alone when it is not sent", () => {
    expect(menuItemSchema.parse(item).guide).toBeUndefined()
  })

  it("comes back from the form as it was saved", () => {
    const guide = { covered: ["Bath", "Haircut"], notCovered: ["Medical treatment"], needs: ["Running water"], equipment: [{ name: "Clippers", photo: "" }], results: [{ before: "a.jpg", after: "b.jpg" }], work: ["w.jpg"], reels: [{ video: "r.mp4", poster: "r.jpg", link: "" }] }
    expect(guideFrom(guideDraft(guide))).toEqual(guide)
    expect(menuItemSchema.parse({ ...item, guide }).guide).toEqual(guide)
  })

  it("drops blank lines and rows nobody filled in", () => {
    const draft = { ...guideDraft(undefined), covered: "Bath\n\n  Haircut  \n", equipment: [{ id: "1", name: " ", photo: "" }], results: [{ id: "1", before: "", after: "" }] }
    expect(guideFrom(draft)).toEqual({ covered: ["Bath", "Haircut"], notCovered: [], needs: [], equipment: [], results: [], work: [], reels: [] })
  })

  it("copies another service into the empty sections only, never its before and after photos, past work or reels", () => {
    const from = { covered: ["Bath"], notCovered: [], needs: ["Running water"], equipment: [{ name: "Towels", photo: "t.jpg" }], results: [{ before: "a.jpg", after: "b.jpg" }], work: ["w.jpg"], reels: [{ video: "r.mp4", poster: "", link: "" }] }
    const { draft, copied } = copyGuide({ ...guideDraft(undefined), covered: "My own line" }, from)
    expect(copied).toBe(2)
    expect(guideFrom(draft)).toEqual({ covered: ["My own line"], notCovered: [], needs: ["Running water"], equipment: from.equipment, results: [], work: [], reels: [] })
    expect(copyGuide(draft, from).copied).toBe(0)
  })

  it("offers only other services that have something to copy", () => {
    const empty = { covered: [], notCovered: [], needs: [], equipment: [], results: [{ before: "a.jpg", after: "b.jpg" }] }
    const full = { ...empty, needs: ["Running water"] }
    expect(guideSources([{ id: "1", name: "A", guide: full }, { id: "2", name: "B", guide: full }, { id: "3", name: "C", guide: empty }, { id: "4", name: "D" }], "1").map((s) => s.id)).toEqual(["2"])
  })

  it("refuses half a before and after pair, equipment without a name, and lists that are too long", () => {
    const ok = (guide: object) => menuItemSchema.safeParse({ ...item, guide }).success
    expect(ok({ results: [{ before: "a.jpg", after: "" }] })).toBe(false)
    expect(ok({ equipment: [{ name: "", photo: "a.jpg" }] })).toBe(false)
    expect(ok({ needs: Array.from({ length: GUIDE_LIMITS.needs }, (_, i) => `${i}`) })).toBe(true)
    expect(ok({ needs: Array.from({ length: GUIDE_LIMITS.needs + 1 }, (_, i) => `${i}`) })).toBe(false)
  })
})

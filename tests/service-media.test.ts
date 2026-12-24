import { describe, expect, it } from "vitest"

import { menuItemSchema } from "../lib/restaurant/menu"
import { guideDraft, guideFrom } from "../lib/restaurant/service-guide"
import { isInstagramLink, ownReelKey, reelVideoExt } from "../lib/restaurant/service-media"

const storage = { publicUrl: (key: string) => `https://cdn.example/${key}` }
const SHOP = "11111111-1111-4111-8111-111111111111"
const FILE = "22222222-2222-4222-8222-222222222222"

describe("reels", () => {
  it("accepts only this shop's own reel files", () => {
    expect(ownReelKey(storage, SHOP, `https://cdn.example/dealers/${SHOP}/reels/${FILE}.mp4`)).toBe(`dealers/${SHOP}/reels/${FILE}.mp4`)
    expect(ownReelKey(storage, SHOP, `https://cdn.example/dealers/other/reels/${FILE}.mp4`)).toBeNull()
    expect(ownReelKey(storage, SHOP, `https://cdn.example/dealers/${SHOP}/reels/../menu/${FILE}.mp4`)).toBeNull()
    expect(ownReelKey(storage, SHOP, `https://cdn.example/dealers/${SHOP}/reels/${FILE}.exe`)).toBeNull()
    expect(ownReelKey(storage, SHOP, `https://elsewhere.example/video.mp4`)).toBeNull()
  })

  it("knows the video types", () => {
    expect(reelVideoExt("video/mp4")).toBe("mp4")
    expect(reelVideoExt("video/quicktime")).toBe("mov")
    expect(reelVideoExt("image/jpeg")).toBeUndefined()
  })

  it("links only to instagram.com over https", () => {
    expect(isInstagramLink("")).toBe(true)
    expect(isInstagramLink("https://www.instagram.com/reel/abc/")).toBe(true)
    expect(isInstagramLink("https://instagram.com/reel/abc/")).toBe(true)
    expect(isInstagramLink("http://instagram.com/reel/abc/")).toBe(false)
    expect(isInstagramLink("https://instagram.com.evil.example/reel")).toBe(false)
    expect(isInstagramLink("javascript:alert(1)")).toBe(false)
  })

  it("refuses more than 4 reels and a link to another site", () => {
    const reel = { video: "v", poster: "", link: "" }
    const base = { name: "Bridal", price: 100 }
    expect(menuItemSchema.safeParse({ ...base, guide: { reels: [reel, reel, reel, reel] } }).success).toBe(true)
    expect(menuItemSchema.safeParse({ ...base, guide: { reels: [reel, reel, reel, reel, reel] } }).success).toBe(false)
    expect(menuItemSchema.safeParse({ ...base, guide: { reels: [{ ...reel, link: "https://example.com" }] } }).success).toBe(false)
  })
})

describe("past work and reels in the form", () => {
  it("survive a round trip, and old guides without them still open", () => {
    const saved = { covered: [], notCovered: [], needs: [], equipment: [], results: [], work: ["a.jpg", "b.jpg"], reels: [{ video: "v.mp4", poster: "p.jpg", link: " https://instagram.com/reel/x " }] }
    const back = guideFrom(guideDraft(saved))
    expect(back.work).toEqual(["a.jpg", "b.jpg"])
    expect(back.reels).toEqual([{ video: "v.mp4", poster: "p.jpg", link: "https://instagram.com/reel/x" }])
    const old = guideFrom(guideDraft({ covered: ["x"], notCovered: [], needs: [], equipment: [], results: [] }))
    expect(old.work).toEqual([])
    expect(old.reels).toEqual([])
  })
})

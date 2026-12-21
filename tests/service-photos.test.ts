import { describe, expect, it } from "vitest"

import { MAX_PHOTOS, menuItemSchema } from "@/lib/restaurant/menu"
import { dishPhotos } from "@/lib/restaurant/storefront"

describe("several photos for one service", () => {
  it("shows the cover first, then the rest, each once", () => {
    expect(dishPhotos({ imageUrl: "a.jpg", details: { photos: ["b.jpg", "a.jpg", "c.jpg"] } })).toEqual(["a.jpg", "b.jpg", "c.jpg"])
    expect(dishPhotos({ imageUrl: "a.jpg", details: {} })).toEqual(["a.jpg"])
    expect(dishPhotos({ imageUrl: null, details: {} })).toEqual([])
  })

  it("leaves the photos alone when they are not sent, and refuses too many", () => {
    const item = { name: "Cat grooming", price: 999 }
    expect(menuItemSchema.parse(item).photos).toBeUndefined()
    const photos = (n: number) => Array.from({ length: n }, (_, i) => `${i}.jpg`)
    expect(menuItemSchema.safeParse({ ...item, photos: photos(MAX_PHOTOS - 1) }).success).toBe(true)
    expect(menuItemSchema.safeParse({ ...item, photos: photos(MAX_PHOTOS) }).success).toBe(false)
  })
})

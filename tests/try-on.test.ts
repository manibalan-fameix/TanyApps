import { describe, expect, it } from "vitest"

import { hasFashion, readFashion } from "../lib/restaurant/fashion.ts"
import { fetchGarmentPhoto, runTryOn, tryOnConfigured } from "../lib/restaurant/try-on.ts"

const env = { TRYON_URL: "https://gpu.example/", TRYON_SECRET: "s3cret" }
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" })
const fake = (res: Response | Error) => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetcher = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    if (res instanceof Error) throw res
    return res
  }) as typeof fetch
  return { fetcher, calls }
}

describe("try-on setting on a clothing piece", () => {
  it("is off unless the owner picked a body part, and a bad value reads as off", () => {
    expect(readFashion({}).tryOn).toBe("")
    expect(readFashion({ tryOn: "tops" }).tryOn).toBe("tops")
    expect(readFashion({ tryOn: "hats", fit: "Slim" })).toMatchObject({ tryOn: "", fit: "Slim" })
    expect(hasFashion(readFashion({ tryOn: "one-pieces" }))).toBe(true)
  })
})

describe("try-on service", () => {
  it("is only offered when both the address and the secret are set", () => {
    expect(tryOnConfigured(env)).toBe(true)
    expect(tryOnConfigured({ TRYON_URL: "https://gpu.example" })).toBe(false)
    expect(tryOnConfigured({})).toBe(false)
  })

  it("sends both photos with the secret and returns the picture", async () => {
    const { fetcher, calls } = fake(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }))
    const out = await runTryOn({ person: jpeg(), garment: jpeg(), category: "bottoms" }, env, fetcher)
    expect(out.ok && new Uint8Array(out.image)).toEqual(new Uint8Array([1, 2, 3]))
    expect(calls[0].url).toBe("https://gpu.example/tryon")
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe("Bearer s3cret")
    const form = calls[0].init?.body as FormData
    expect(form.get("category")).toBe("bottoms")
    expect(form.get("person")).toBeInstanceOf(Blob)
  })

  it("turns the service's answers into plain messages for the customer", async () => {
    const busy = await runTryOn({ person: jpeg(), garment: jpeg(), category: "tops" }, env, fake(new Response("{}", { status: 503 })).fetcher)
    expect(busy).toMatchObject({ ok: false, status: 503 })
    const bad = await runTryOn({ person: jpeg(), garment: jpeg(), category: "tops" }, env, fake(new Response("{}", { status: 415 })).fetcher)
    expect(bad).toMatchObject({ ok: false, status: 422 })
    const down = await runTryOn({ person: jpeg(), garment: jpeg(), category: "tops" }, env, fake(new Error("refused")).fetcher)
    expect(down).toMatchObject({ ok: false, status: 503 })
    const off = await runTryOn({ person: jpeg(), garment: jpeg(), category: "tops" }, {}, fake(new Error("never called")).fetcher)
    expect(off).toMatchObject({ ok: false, status: 503 })
  })

  it("only passes on product photos that are images, and only over http(s)", async () => {
    const ok = await fetchGarmentPhoto("/media/a.jpg", "https://shop.example/api/t/try-on", fake(new Response(new Uint8Array([1]), { headers: { "content-type": "image/webp" } })).fetcher)
    expect(ok?.type).toBe("image/webp")
    expect(await fetchGarmentPhoto("/a", "https://shop.example", fake(new Response("<html>", { headers: { "content-type": "text/html" } })).fetcher)).toBeNull()
    expect(await fetchGarmentPhoto("file:///etc/passwd", "https://shop.example", fake(new Error("never")).fetcher)).toBeNull()
  })
})

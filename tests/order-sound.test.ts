import { existsSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { DEFAULT_ORDER_SOUND, ORDER_SOUNDS, asOrderSound } from "@/components/restaurant/order-sound"

describe("new-order sound", () => {
  it("has a recording in public/ for every voice", () => {
    for (const s of ORDER_SOUNDS) if (s.file) expect(existsSync(join(process.cwd(), "public", s.file)), s.file).toBe(true)
  })
  it("keeps a known choice and falls back to the default for anything else", () => {
    for (const s of ORDER_SOUNDS) expect(asOrderSound(s.value)).toBe(s.value)
    for (const bad of [null, undefined, "", "voice-9", 1]) expect(asOrderSound(bad)).toBe(DEFAULT_ORDER_SOUND)
  })
})

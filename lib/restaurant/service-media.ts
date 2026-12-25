import type { StorageAdapter } from "../storage/types.ts"

/** TanyExpert: short videos of the work (reels) on a service. One number to change if a limit needs to move. */
export const MAX_REEL_BYTES = 50 * 1024 * 1024
export const REEL_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const
const VIDEO_EXT: Record<string, "mp4" | "mov" | "webm"> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" }
export const reelVideoExt = (contentType: string) => VIDEO_EXT[contentType]

/** Where one shop's reel lives: under the shop's own folder, like its photos. */
export const reelKey = (dealerId: string, id: string, ext: "mp4" | "mov" | "webm") => `dealers/${dealerId}/reels/${id}.${ext}`

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const REEL_NAME = new RegExp(`^${UUID}\\.(mp4|mov|webm)$`)

/** The storage key of a reel this shop uploaded, or null for anything else (another shop's file, another site, a made-up name). */
export function ownReelKey(storage: Pick<StorageAdapter, "publicUrl">, dealerId: string, url: string): string | null {
  const prefix = storage.publicUrl(`dealers/${dealerId}/reels/`)
  if (!url.startsWith(prefix)) return null
  const name = url.slice(prefix.length)
  return REEL_NAME.test(name) ? `dealers/${dealerId}/reels/${name}` : null
}

/** A link to the same reel on Instagram: only instagram.com addresses, so a service page never sends people to another site. Empty is fine. */
export function isInstagramLink(value: string): boolean {
  if (value === "") return true
  try {
    const u = new URL(value)
    return u.protocol === "https:" && (u.hostname === "instagram.com" || u.hostname === "www.instagram.com")
  } catch {
    return false
  }
}

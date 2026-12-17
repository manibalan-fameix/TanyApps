/** Where a post can be sent, and the links and messages for each. Safe in the browser and on the server. */
export const SHARE_CHANNELS = ["whatsapp", "instagram", "facebook"] as const
export type ShareChannel = (typeof SHARE_CHANNELS)[number]

/** The link tagged with the app it is going to, so visits can be told apart (lib/analytics/events.ts classifySource). */
export function trackedLink(url: string, channel: ShareChannel): string {
  const u = new URL(url)
  u.searchParams.set("utm_source", channel)
  return u.toString()
}

/** The caption the owner wrote, followed by the link. */
export function shareMessage(caption: string, link: string): string {
  const text = caption.trim()
  return text ? `${text}\n\n${link}` : link
}

export const whatsappShareUrl = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`

/** Facebook's share window takes a link only. It does not accept caption text, so the caption is copied for pasting. */
export const facebookShareUrl = (link: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`

/** The storage key inside a business photo address, so the photo can be read through our own origin and drawn on a poster. */
export const mediaKeyOf = (url: string): string | null => /dealers\/[0-9a-f-]{36}\/[^?#]+/i.exec(url)?.[0] ?? null

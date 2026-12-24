import { z } from "zod"

import { distanceKm, type Point } from "../core/geo/distance"
import { validCoords } from "./location"

// Distance helpers moved to lib/core/geo; re-exported so existing imports keep working.
export { distanceKm, formatKm } from "../core/geo/distance"

export const MIN_RADIUS_KM = 0.5
export const MAX_RADIUS_KM = 100

/** The restaurant's own location and, when set, how far from it delivery goes. */
export const serviceAreaSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  /** A readable address for the pin, so the owner can recognise what they picked. */
  address: z.string().trim().max(300).default(""),
  /** Null means no distance limit: delivery is decided by delivery zones alone. */
  radiusKm: z.number().min(MIN_RADIUS_KM).max(MAX_RADIUS_KM).nullable().default(null),
  /**
   * How far orders can come from. "local": only inside the distance or zones above. "india": anywhere in India too, sent
   * by Shiprocket courier at Shiprocket's live price (needs the shop's Shiprocket account). Missing means "local".
   */
  reach: z.enum(["local", "india"]).optional(),
})
export type ServiceArea = z.infer<typeof serviceAreaSchema>
export type Reach = NonNullable<ServiceArea["reach"]>

/** Reads what was saved, ignoring anything damaged or outside India. */
export function readServiceArea(stored: unknown): ServiceArea | null {
  const parsed = serviceAreaSchema.safeParse(stored)
  return parsed.success && validCoords(parsed.data.lat, parsed.data.lng) ? parsed.data : null
}

export type RadiusCheck = { distanceKm: number; radiusKm: number; within: boolean }

/** Whether a guest's point is inside the radius. Null when no radius is set, so nothing is limited. */
export function checkRadius(area: ServiceArea | null, point: Point | null): RadiusCheck | null {
  if (!area || area.radiusKm === null || !point) return null
  const d = distanceKm(area, point)
  return { distanceKm: Math.round(d * 10) / 10, radiusKm: area.radiusKm, within: d <= area.radiusKm }
}

/** A small OpenStreetMap picture of the spot, sized to show roughly the whole radius. No account or key needed. */
export function osmEmbedUrl(lat: number, lng: number, radiusKm: number | null): string {
  const km = Math.max(radiusKm ?? 1.5, 0.8) * 1.3
  const dLat = km / 111
  const dLng = km / (111 * Math.max(Math.cos((lat * Math.PI) / 180), 0.2))
  const bbox = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((n) => n.toFixed(5)).join("%2C")
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lng}`
}

/**
 * The same spot on Google's free Maps Embed (place mode, no charge per view), zoomed so the radius fits a map whose
 * smaller side is `fitPx`. Google lays an address card over the top `cropPx`, which the page crops off, so the centre
 * sits that much further north and the pin lands in the middle of what shows. `radiusPx` is the radius on screen, for
 * the circle the page draws over the map (the embed cannot draw one).
 */
export function googleEmbed(key: string, lat: number, lng: number, radiusKm: number | null, { fitPx = 224, cropPx = 96 } = {}): { url: string; radiusPx: number | null } {
  const spanM = Math.max(radiusKm ?? 1.5, 0.8) * 2.6 * 1000
  const cos = Math.max(Math.cos((lat * Math.PI) / 180), 0.2)
  const zoom = Math.max(3, Math.min(17, Math.floor(Math.log2((156543.03 * cos * fitPx) / spanM))))
  const metresPerPx = (156543.03 * cos) / 2 ** zoom
  const centreLat = lat + ((cropPx / 2) * metresPerPx) / 111_320
  const q = `${lat.toFixed(6)},${lng.toFixed(6)}`
  return {
    url: `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${q}&center=${centreLat.toFixed(6)},${lng.toFixed(6)}&zoom=${zoom}`,
    radiusPx: radiusKm ? Math.round((radiusKm * 1000) / metresPerPx) : null,
  }
}

/**
 * What a business's public page may know about where it is. A professional often works from home, so their page only gets the rough
 * area (about 1 km, to centre the customer's map) and how far they travel: never the address or the exact spot.
 */
export const publicServiceArea = (area: ServiceArea | null, travels: boolean): ServiceArea | null =>
  area && travels ? { ...area, lat: Math.round(area.lat * 100) / 100, lng: Math.round(area.lng * 100) / 100, address: "" } : area

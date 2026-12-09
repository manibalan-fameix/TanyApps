import { z } from "zod"

const place = z.string().trim().max(100)
export const publicLocationSchema = z.object({
  locality: place,
  city: place,
  district: place,
  state: place,
  pin: z.string().regex(/^(?:[1-9]\d{5})?$/),
  serviceAreas: z.array(place.min(1)).max(30),
  confirmedAt: z.string().datetime(),
})
export type PublicLocation = z.infer<typeof publicLocationSchema>

/** The pilot publishes named areas only. Fulfillment addresses and exact pins stay server-side. */
export function publicPlace(value: unknown) {
  const result = publicLocationSchema.safeParse(value)
  return result.success ? result.data : null
}

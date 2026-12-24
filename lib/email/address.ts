import { z } from "zod"

import { blindIndex } from "../crypto/blind-index"

const emailSchema = z.string().trim().toLowerCase().email().max(254)

/** A lower-cased, trimmed email address, or null when it is not one. */
export function normalizeEmail(input: unknown): string | null {
  const parsed = emailSchema.safeParse(input)
  return parsed.success ? parsed.data : null
}

/**
 * The keyed hash every table uses for an email address (team invites, the outbox, the do-not-send list). The same for every shop,
 * so a bounced address is known as bounced everywhere without anyone storing it in the clear.
 */
export const emailHash = (normalized: string) => blindIndex("email", normalized)

import { eq } from "drizzle-orm"

import { unscopedDb } from "../db/client"
import { vendorOtpBlocks } from "../db/schema"

/** True when the error means migration 0058 has not been applied yet, so nobody can have been blocked. */
export const blocksTableMissing = (error: unknown): boolean =>
  ((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code) === "42P01"

/** Whether the Tany team has stopped WhatsApp codes for this number. Any other database problem throws, so no code goes out unchecked. */
export async function isOtpBlocked(phone: string): Promise<boolean> {
  try {
    const [row] = await unscopedDb.select({ phone: vendorOtpBlocks.phone }).from(vendorOtpBlocks).where(eq(vendorOtpBlocks.phone, phone)).limit(1)
    return Boolean(row)
  } catch (error) {
    if (blocksTableMissing(error)) return false
    throw error
  }
}

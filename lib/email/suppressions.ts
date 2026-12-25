/** The do-not-send list (lib/db/schema/email.ts). Until migration 0071 is applied, nothing is on it and adding is a no-op. */
import { eq } from "drizzle-orm"

import { countMetric } from "../core/metrics"
import { unscopedDb } from "../db/client"
import { emailSuppressions } from "../db/schema"

export type SuppressionReason = "hard_bounce" | "complaint" | "unsubscribed" | "manual"

const tableMissing = (error: unknown) => ((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code) === "42P01"

export async function isSuppressed(emailHash: string): Promise<boolean> {
  try {
    const rows = await unscopedDb.select({ h: emailSuppressions.emailHash }).from(emailSuppressions).where(eq(emailSuppressions.emailHash, emailHash)).limit(1)
    return rows.length > 0
  } catch (error) {
    if (tableMissing(error)) return false
    throw error
  }
}

/** Adds an address. The first reason stays: a complaint is not turned into a bounce or the other way round. */
export async function suppress(emailHash: string, reason: SuppressionReason, source: string): Promise<void> {
  try {
    await unscopedDb.insert(emailSuppressions).values({ emailHash, reason, source }).onConflictDoNothing()
    countMetric("email_suppressed", { reason, source })
  } catch (error) {
    if (!tableMissing(error)) throw error
  }
}

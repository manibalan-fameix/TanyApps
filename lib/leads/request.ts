import { z } from "zod"

import { normalizePhone } from "../crypto/blind-index"
import { type BusinessHours, isOpenAt } from "../hours"

const DAY = 24 * 60 * 60_000
/** How far ahead a test drive can be asked for. */
export const TEST_DRIVE_DAYS = 30
export const MAX_QUESTION = 600

const who = {
  carSlug: z.string().trim().min(1).max(200),
  name: z.string().trim().min(2, "Enter your name.").max(60),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const phone = normalizePhone(v)
      if (phone) return phone
      ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit mobile number." })
      return z.NEVER
    }),
}

const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("enquiry"), ...who, message: z.string().trim().max(MAX_QUESTION, "Please keep your question shorter.").default("") }),
  z.object({
    kind: z.literal("test_drive"),
    ...who,
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time."),
  }),
])

export type LeadRequest = { source: "test_drive" | "enquiry"; carSlug: string; name: string; phone: string; preferredAt: Date | null; message: string | null }
export type LeadRequestFail = { ok: false; error: string; field?: string }

/** Checks what a buyer typed. A test drive must be in the future, within a month, and while the showroom is open (when it has set its hours). */
export function readLeadRequest(input: unknown, hours: BusinessHours | null | undefined, now = new Date()): { ok: true; lead: LeadRequest } | LeadRequestFail {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") || undefined }
  }
  const { carSlug, name, phone, kind } = parsed.data
  if (kind === "enquiry") return { ok: true, lead: { source: kind, carSlug, name, phone, preferredAt: null, message: parsed.data.message || null } }

  // The showroom's day, not the server's: India has no daylight saving, so a fixed +05:30 is exact.
  const at = new Date(`${parsed.data.date}T${parsed.data.time}:00+05:30`)
  if (Number.isNaN(at.getTime())) return { ok: false, error: "Pick a date.", field: "date" }
  if (at <= now) return { ok: false, error: "Pick a time in the future.", field: "time" }
  if (at.getTime() > now.getTime() + TEST_DRIVE_DAYS * DAY) return { ok: false, error: `Pick a day in the next ${TEST_DRIVE_DAYS} days.`, field: "date" }
  if (isOpenAt(hours, at) === false) return { ok: false, error: "The showroom is closed then.", field: "time" }
  return { ok: true, lead: { source: kind, carSlug, name, phone, preferredAt: at, message: null } }
}

/** A second question from the same person joins the first. The oldest words go when it gets too long. */
export function joinQuestions(before: string | null, next: string | null): string | null {
  if (!next || !before) return next ?? before
  if (before.split("\n\n").includes(next)) return before
  return `${before}\n\n${next}`.slice(-3 * MAX_QUESTION)
}

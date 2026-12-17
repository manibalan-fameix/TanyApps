"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { audit } from "@/lib/core/audit"
import { industrySession } from "@/lib/core/guards"
import { rateLimit } from "@/lib/core/rate-limit"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { scopedDb } from "@/lib/db/scoped"
import { ORDER_INDUSTRIES } from "@/lib/verticals"
import { ConnectError, connectWhatsApp, disconnectWhatsApp, refreshTemplates, resumeSending, setUpdateEnabled, setUpdatesEnabled } from "@/lib/whatsapp/connect"
import { UPDATE_KEYS } from "@/lib/whatsapp/updates"

type Result = { ok: true } | { ok: false; error: string }

/**
 * Every WhatsApp setting is the owner's alone. The business comes from the signed-in session, never from the request, and
 * each change is recorded in the audit log.
 */
async function requireOwner(action: string, run: (dealerId: string) => Promise<void>, diff: Record<string, unknown> = {}): Promise<Result> {
  const session = await industrySession(ORDER_INDUSTRIES)
  if (!session) return { ok: false, error: "Please sign in again." }
  if (!session.owner) return { ok: false, error: "Only the owner can change this." }
  if (!(await rateLimit(`wa-settings:${session.dealer.id}`, 30, 10 * 60_000))) return { ok: false, error: "Too many changes. Please wait a few minutes." }
  try {
    await run(session.dealer.id)
  } catch (error) {
    if (error instanceof ConnectError) return { ok: false, error: error.message }
    console.error(`whatsapp ${action} failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  await audit(scopedDb(session.dealer.id), { actorType: "user", actorId: session.userId, action: `whatsapp.${action}`, entity: "whatsapp", entityId: session.dealer.id, diff })
  revalidatePath("/whatsapp")
  return { ok: true }
}

const signup = z.object({ code: z.string().min(8).max(4096), wabaId: z.string().max(40).optional(), phoneNumberId: z.string().max(40).optional() })

export async function connectAction(input: unknown): Promise<Result> {
  const parsed = signup.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Meta's sign-up response was not valid. Please start again." }
  return requireOwner("connect", (id) => connectWhatsApp(id, parsed.data))
}

export async function disconnectAction(): Promise<Result> {
  return requireOwner("disconnect", disconnectWhatsApp)
}

export async function refreshTemplatesAction(): Promise<Result> {
  return requireOwner("templates_refresh", refreshTemplates)
}

export async function resumeAction(): Promise<Result> {
  return requireOwner("resume", resumeSending)
}

export async function setUpdatesAction(on: unknown): Promise<Result> {
  if (typeof on !== "boolean") return { ok: false, error: "Choose on or off." }
  return requireOwner("updates", (id) => setUpdatesEnabled(id, on), { on })
}

export async function setUpdateAction(update: unknown, on: unknown): Promise<Result> {
  const parsed = z.object({ update: z.enum(UPDATE_KEYS), on: z.boolean() }).safeParse({ update, on })
  if (!parsed.success) return { ok: false, error: "Choose on or off." }
  return requireOwner("update", (id) => setUpdateEnabled(id, parsed.data.update, parsed.data.on), parsed.data)
}

"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { z } from "zod"

import { getDealerContext } from "@/lib/auth/context"
import { type SendOtpResult, sendOtp } from "@/lib/auth/whatsapp-otp"
import { audit } from "@/lib/core/audit"
import { clientIp } from "@/lib/core/client-ip"
import { rateLimit } from "@/lib/core/rate-limit"
import { scopedDb } from "@/lib/db/scoped"
import { adminUrl } from "@/lib/env"
import { testAndSave } from "@/lib/erp/connect"
import { approvePairing, denyPairing, removeDevice } from "@/lib/erp/devices"
import { checkPairOtp } from "@/lib/erp/pair-otp"
import { ownerPairOtp } from "@/lib/erp/pair-otp-owner"
import { AGENT_PROVIDERS, isAgentProvider, parseErpInput } from "@/lib/erp/profiles"
import { createApiKey, disconnectErp, getConnectionRow, requestSync, retryOrderExport, revokeApiKey, rotateWebhookToken, setItemLink, updateErpSettings } from "@/lib/erp/store"
import { syncConnection } from "@/lib/erp/sync"
import { ORDER_INDUSTRIES } from "@/lib/verticals"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const PATH = "/settings/erp"

async function owner() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return { ctx: null, error: "Please sign in again." }
  if (ctx.role !== "owner") return { ctx: null, error: "Only the owner can connect business software." }
  if (!ctx.dealerInDb) return { ctx: null, error: "Not available in the local demo account." }
  if (!(ORDER_INDUSTRIES as readonly string[]).includes(ctx.dealer.industry)) return { ctx: null, error: "ERP connections are for shops that sell products." }
  return { ctx, error: null }
}

const failed = (what: string, error: unknown): { ok: false; error: string } => {
  console.error(`${what} failed: ${error instanceof Error ? error.message : "unknown"}`)
  return { ok: false, error: "Something went wrong. Please try again." }
}

/** Tests the keys against the ERP, then saves them encrypted. Nothing is saved when the test fails. */
export async function connectErp(input: unknown): Promise<Result<{ accountLabel: string }>> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  if (!(await rateLimit(`erp-connect:${who.ctx.user.id}`, 8, 10 * 60_000))) return { ok: false, error: "Too many attempts. Try again in a few minutes." }
  const parsed = parseErpInput(input)
  if (!parsed.ok) return parsed
  try {
    const result = await testAndSave(who.ctx.dealer.id, parsed.provider, parsed.credentials)
    if (!result.ok) return result
    revalidatePath(PATH)
    return { ok: true, accountLabel: result.accountLabel }
  } catch (error) {
    return failed("erp connect", error)
  }
}

/** Runs a sync now, in this request, for up to 15 seconds. A large first read continues on the scheduler. */
export async function syncErpNow(): Promise<Result<{ message: string; finished: boolean }>> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  if (!(await rateLimit(`erp-sync-now:${who.ctx.dealer.id}`, 6, 5 * 60_000))) return { ok: false, error: "A sync just ran. Try again in a minute." }
  try {
    const row = await getConnectionRow(who.ctx.dealer.id)
    if (!row) return { ok: false, error: "Connect your software first." }
    if (isAgentProvider(row.provider)) {
      // The shop computer reads the ERP: it is asked to, and does so at its next check-in (within 30 seconds).
      await requestSync(who.ctx.dealer.id, row.id)
      revalidatePath(PATH)
      return { ok: true, message: "Your shop computer will sync within a minute.", finished: true }
    }
    const outcome = await syncConnection(row, "manual", 15_000)
    revalidatePath(PATH)
    return outcome.ok ? { ok: true, message: outcome.message, finished: outcome.finished } : { ok: false, error: outcome.message }
  } catch (error) {
    return failed("erp sync now", error)
  }
}

const name = z.string().trim().max(120)
const optionsSchema = z.object({
  safetyStock: z.number().int().min(0).max(1000).optional(),
  desktop: z
    .object({
      company: name,
      partyLedger: name,
      salesLedger: name,
      godown: name,
      exportFolder: z
        .string()
        .trim()
        .max(260)
        .refine((v) => !/[\u0000-\u001f<>"|?*]/.test(v), "Use a folder path like C:\\Busy\\Exports."),
      stockGodowns: z
        .array(name.min(1))
        .max(50)
        .transform((list) => [...new Set(list)]),
      voucherType: name,
      numberPrefix: z.string().trim().max(12).regex(/^[A-Za-z0-9/_-]*$/, "Use letters, numbers, - / or _ in the bill prefix."),
      gstType: z.enum(["intra", "inter"]),
      cgstLedger: name,
      sgstLedger: name,
      igstLedger: name,
      deliveryLedger: name,
      discountLedger: name,
      tipLedger: name,
    })
    .partial()
    .optional(),
  pullItems: z.boolean().optional(),
  pushOrders: z.boolean().optional(),
  createMissing: z.boolean().optional(),
  orderDocument: z.enum(["sales_order", "invoice"]).optional(),
  status: z.enum(["connected", "paused"]).optional(),
})

export async function updateErpOptions(input: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = optionsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message?.startsWith("Use ") ? parsed.error.issues[0].message : "Check the options." }
  try {
    const { desktop, ...rest } = parsed.data
    const row = await getConnectionRow(who.ctx.dealer.id)
    if (!row) return { ok: false, error: "Connect your software first." }
    if (!(await updateErpSettings(who.ctx.dealer.id, { ...rest, ...(desktop ? { desktop: { ...row.settings.desktop, ...desktop } } : {}) }))) return { ok: false, error: "Connect your software first." }
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp options", error)
  }
}

/** Removes the connection, its item links and history. Products, prices and stock already in Tany stay as they are. */
export async function disconnectErpAction(): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  try {
    await disconnectErp(who.ctx.dealer.id)
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp disconnect", error)
  }
}

/** A new webhook link. Shown once; making another one stops the old link working. */
export async function createWebhookLink(): Promise<Result<{ url: string }>> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  try {
    const row = await getConnectionRow(who.ctx.dealer.id)
    if (!row) return { ok: false, error: "Connect your software first." }
    const token = await rotateWebhookToken(who.ctx.dealer.id, row.id)
    revalidatePath(PATH)
    return { ok: true, url: adminUrl(`/api/webhooks/erp/${row.id}/${token}`) }
  } catch (error) {
    return failed("erp webhook link", error)
  }
}

const linkSchema = z.object({ linkId: z.uuid(), itemId: z.uuid().nullable() })

export async function linkErpItem(input: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = linkSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Choose a product." }
  try {
    if (!(await setItemLink(who.ctx.dealer.id, parsed.data.linkId, { itemId: parsed.data.itemId }))) return { ok: false, error: "That product was not found." }
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp link item", error)
  }
}

export async function ignoreErpItem(input: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.object({ linkId: z.uuid(), ignored: z.boolean() }).safeParse(input)
  if (!parsed.success) return { ok: false, error: "Something went wrong." }
  try {
    await setItemLink(who.ctx.dealer.id, parsed.data.linkId, { ignored: parsed.data.ignored })
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp ignore item", error)
  }
}

export async function retryErpOrder(orderId: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.uuid().safeParse(orderId)
  if (!parsed.success) return { ok: false, error: "Something went wrong." }
  try {
    await retryOrderExport(who.ctx.dealer.id, parsed.data)
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp retry order", error)
  }
}

export async function createErpApiKey(name: unknown): Promise<Result<{ key: string }>> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.string().trim().min(2, "Name the key, like the vendor's name.").max(60).safeParse(name)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Name the key." }
  if (!(await rateLimit(`erp-api-key:${who.ctx.user.id}`, 10, 60 * 60_000))) return { ok: false, error: "Too many keys made. Try again later." }
  try {
    const key = await createApiKey(who.ctx.dealer.id, parsed.data)
    revalidatePath(PATH)
    return { ok: true, key }
  } catch (error) {
    return failed("erp api key", error)
  }
}

export async function revokeErpApiKey(id: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.uuid().safeParse(id)
  if (!parsed.success) return { ok: false, error: "Something went wrong." }
  try {
    await revokeApiKey(who.ctx.dealer.id, parsed.data)
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp revoke key", error)
  }
}

// ── Shop computers (Tany Connect) ─────────────────────────────────────────────

/**
 * The owner approves a shop computer waiting with this code. The computer collects its own key on its next poll; the owner
 * never sees it. A shop has one computer, so an older one stops working when the new one connects.
 */
/** Sends the owner a WhatsApp code before a shop computer is connected. The number is the owner's own, never taken from the request. */
export async function sendErpPairOtp(): Promise<SendOtpResult> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const otp = await ownerPairOtp(who.ctx)
  if (!otp.required) return { ok: false, error: "Your login has no mobile number." }
  return sendOtp(otp.phone, "pair", clientIp(await headers()))
}

/**
 * Connects a shop computer to the owner's shop. `otpProof` is the signed result the browser got when the owner typed the
 * WhatsApp code sent to their own mobile; it is checked here against the number on their login.
 */
export async function approveErpDevice(code: unknown, software: unknown = "tally", otpProof?: unknown): Promise<Result<{ deviceName: string }>> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.string().max(20).safeParse(code)
  if (!parsed.success) return { ok: false, error: "Check the code." }
  const chosen = z.enum(AGENT_PROVIDERS).safeParse(software)
  if (!chosen.success) return { ok: false, error: "Choose the software on that computer." }
  if (!(await rateLimit(`erp-approve:${who.ctx.user.id}`, 10, 10 * 60_000))) return { ok: false, error: "Too many tries. Wait a few minutes." }
  try {
    const otpError = await checkPairOtp(await ownerPairOtp(who.ctx), otpProof)
    if (otpError) return { ok: false, error: otpError }
    const result = await approvePairing(who.ctx.dealer.id, who.ctx.user.id, parsed.data, chosen.data)
    if (!result.ok) return result
    await audit(scopedDb(who.ctx.dealer.id), { actorType: "user", actorId: who.ctx.user.id, action: "erp.device_approved", entity: "erp_device", entityId: who.ctx.dealer.id, diff: { device: result.deviceName, software: chosen.data, otp: typeof otpProof === "string" } })
    revalidatePath(PATH)
    return { ok: true, deviceName: result.deviceName }
  } catch (error) {
    return failed("erp approve device", error)
  }
}

export async function denyErpDevice(code: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.string().max(20).safeParse(code)
  if (!parsed.success) return { ok: false, error: "Check the code." }
  try {
    await denyPairing(parsed.data)
    return { ok: true }
  } catch (error) {
    return failed("erp deny device", error)
  }
}

/** Stops a shop computer's key at once. Prices and stock stay as they are; orders wait until a computer connects again. */
export async function removeErpDevice(id: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const parsed = z.uuid().safeParse(id)
  if (!parsed.success) return { ok: false, error: "Something went wrong." }
  try {
    await removeDevice(who.ctx.dealer.id, parsed.data)
    await audit(scopedDb(who.ctx.dealer.id), { actorType: "user", actorId: who.ctx.user.id, action: "erp.device_removed", entity: "erp_device", entityId: parsed.data })
    revalidatePath(PATH)
    return { ok: true }
  } catch (error) {
    return failed("erp remove device", error)
  }
}

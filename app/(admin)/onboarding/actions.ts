"use server"

import { cookies } from "next/headers"

import { ACTIVE_BUSINESS_COOKIE } from "@/lib/auth/active-business"
import { provenPhone } from "@/lib/auth/whatsapp-otp"
import { claimVerifiedPhone, getOtherProductForUser, getUserContact, getUserPhone } from "@/lib/tenant/user-phone"
import { mapDealerSubdomain } from "@/lib/cloudflare/domains"
import { isFreePlan } from "@/lib/plans"
import { createTrialSubscription } from "@/lib/billing/razorpay"
import { getDealerContext } from "@/lib/auth/context"
import { onboardSchema, slugSchema } from "@/lib/dealers/onboard"
import { tenantUrl } from "@/lib/env"
import { storeLogo } from "@/lib/dealers/logo"
import { parseGatewayInput } from "@/lib/core/payments/gateway-profiles"
import { rateLimit } from "@/lib/core/rate-limit"
import { type GstLookup, lookupGstin } from "@/lib/gst/lookup"
import { clearHeldGst, heldGst, holdGst } from "@/lib/gst/store"
import { BrokenLinkError, recommendProduct } from "@/lib/ai/recommend-product"
import { type ProductKey, productForIndustry } from "@/lib/products"
import { createDealerForOwner, isSlugTaken } from "@/lib/tenant/create-dealer"
import { clearHeldRazorpay, heldRazorpay } from "@/lib/core/payments/pending-razorpay"
import { saveDealerPaymentGateway, saveRazorpayOAuth } from "@/lib/tenant/payment-gateway"
import { canCreateVertical } from "@/lib/verticals"
import type { IndustryKey } from "@/lib/verticals/keys"

export type SlugStatus = "available" | "taken" | "invalid" | "limited"

/** Live "is this web address free?" check. Signed-in users only, and rate limited. */
export async function checkSlug(raw: string): Promise<SlugStatus> {
  // Signed in is enough: a user adding a second product already has a business.
  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") return "invalid"
  if (!(await rateLimit(`slug:${ctx.user.id}`, 60, 60_000))) return "limited"
  const parsed = slugSchema.safeParse(raw)
  if (!parsed.success) return "invalid"
  return (await isSlugTaken(parsed.data)) ? "taken" : "available"
}

/**
 * "Fill from GST": looks the number up in the GST register so the owner does not type their name and address.
 * Each lookup is paid, so it is for signed-in users without a business for this product, and rate limited.
 */
export async function findGstDetails(raw: string, industry: IndustryKey): Promise<GstLookup> {
  const ctx = await getDealerContext(industry)
  if (ctx.status !== "no-dealer") return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`gst-lookup:${ctx.user.id}`, 8, 60 * 60_000, { failClosed: true })))
    return { ok: false, error: "Too many lookups. Fill in your details below." }
  const found = await lookupGstin(String(raw).slice(0, 30))
  if (found.ok && !found.details.active)
    return { ok: false, error: `This GST number is ${found.details.status.toLowerCase() || "not active"}. Fill in your details below.` }
  // Held on the server side, encrypted, until the business is created: signup saves this, not what the browser sends back.
  if (found.ok) await holdGst(ctx.user.id, found.details)
  return found
}

/**
 * Records a phone number the browser just proved by OTP. The proof comes from a WhatsApp code and is
 * checked here: the number comes from the signed proof, never from the request. Returns the 10 digits.
 */
export async function verifyDealerPhone(
  proof: string,
  industry: IndustryKey,
): Promise<{ ok: true; phone: string; notice?: string } | { ok: false; error: string }> {
  const ctx = await getDealerContext(industry)
  if (ctx.status !== "no-dealer")
    return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`verify-phone:${ctx.user.id}`, 10, 10 * 60_000, { failClosed: true })))
    return {
      ok: false,
      error: "Too many attempts. Try again in a few minutes.",
    }
  const proven = await provenPhone(proof, "number")
  if (!proven)
    return {
      ok: false,
      error: "We could not verify that number. Please try again.",
    }
  const claim = await claimVerifiedPhone(ctx.user.id, proven, industry)
  if (!claim.ok)
    return {
      ok: false,
      error: "That number is already used by another account.",
    }
  const product = claim.associatedProduct ?? (await getOtherProductForUser(ctx.user.id, industry))
  return {
    ok: true,
    phone: proven.replace(/\D/g, "").slice(-10),
    notice: product
      ? `This number is already associated with ${product}. You can continue setting up your ${productForIndustry(industry).name} account.`
      : undefined,
  }
}

/** What the browser needs to open Razorpay Checkout for the trial subscription. */
export type TrialCheckout = { subscriptionId: string; keyId: string }

export type CreateResult =
  | { ok: true; url: string; checkout: TrialCheckout | null; gateway: "connected" | "failed" | "skipped" }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> }

export async function createDealership(
  draft: unknown,
  logoDataUrl?: string | null,
  /** The owner's own payment gateway, or nothing when they skipped that step. */
  gatewayInput?: unknown,
  /** Use the Razorpay account the owner connected on the payments step. */
  useHeldRazorpay = false
): Promise<CreateResult> {
  const signedIn = await getDealerContext()
  if (signedIn.status === "anonymous") return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`onboard:${signedIn.user.id}`, 5, 10 * 60_000)))
    return {
      ok: false,
      error: "Too many attempts. Try again in a few minutes.",
    }

  const parsed = onboardSchema.safeParse(draft)
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues)
      fieldErrors[String(issue.path[0])] ??= issue.message
    return { ok: false, fieldErrors }
  }

  // Checked before anything is created, so the owner can correct it.
  const gateway = gatewayInput ? parseGatewayInput(gatewayInput) : null
  if (gateway && !gateway.ok) return { ok: false, fieldErrors: { gateway: gateway.error } }

  // A user may create one dealer per product. A dealer in another product must
  // not block this onboarding flow.
  const ctx = await getDealerContext(parsed.data.industry)
  if (ctx.status !== "no-dealer")
    return { ok: false, error: "You already have an account for this product." }

  // Keep the server-side vertical rollout check even when a vertical is live for everyone.
  const { email } = await getUserContact(ctx.user.id)
  if (!canCreateVertical(parsed.data.industry, email ?? ctx.user.email)) {
    return { ok: false, fieldErrors: { industry: "This product is not available to your account yet." } }
  }

  // The number buyers call must be one this user proved by OTP (here or at sign-in).
  if ((await getUserPhone(ctx.user.id, parsed.data.industry)) !== parsed.data.phone) {
    return {
      ok: false,
      fieldErrors: {
        phone: "Verify this mobile number with the code we send.",
      },
    }
  }

  let logoUrl: string | undefined
  if (logoDataUrl) {
    try {
      logoUrl = (await storeLogo(logoDataUrl, parsed.data.slug)) ?? undefined
    } catch {
      console.error("logo upload failed")
    }
    if (!logoUrl)
      return {
        ok: false,
        fieldErrors: {
          logo: "Could not use that logo. Try a smaller PNG or JPG.",
        },
      }
  }

  let dealerId: string
  try {
    // The dealer id is never taken from the request: the new dealer is linked to the signed-in user only.
    const gst = parsed.data.gstin ? await heldGst(ctx.user.id, parsed.data.gstin) : null
    dealerId = await createDealerForOwner(ctx.user.id, parsed.data, logoUrl, gst)
    if (gst) await clearHeldGst()
  } catch (error) {
    const code =
      (error as { code?: string; cause?: { code?: string } }).cause?.code ??
      (error as { code?: string }).code
    if (code === "23505")
      return {
        ok: false,
        fieldErrors: { slug: "That web address was just taken. Try another." },
      }
    console.error("create dealership failed")
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  // Open the product they just created, not whichever they used last.
  ;(await cookies()).set(ACTIVE_BUSINESS_COOKIE, dealerId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" })
  // The dealer exists at this point. A Cloudflare failure must not undo it: the mapping is an idempotent PUT and can be re-run.
  const mapped = await mapDealerSubdomain(parsed.data.slug)
  if (!mapped.ok && !mapped.skipped)
    console.error(
      `subdomain mapping failed for ${parsed.data.slug}: ${mapped.reason}`
    )

  // Saving the gateway never undoes the new business: the owner can connect it again in Settings.
  let gatewayResult: "connected" | "failed" | "skipped" = "skipped"
  if (gateway) {
    try {
      await saveDealerPaymentGateway({ dealerId, ...gateway.gateway })
      gatewayResult = "connected"
    } catch (error) {
      // Only the error's name: a database error message can repeat the values being saved.
      console.error(`onboarding payment gateway failed: ${error instanceof Error ? error.name : "unknown"}`)
      gatewayResult = "failed"
    }
  }

  if (useHeldRazorpay) {
    try {
      const tokens = await heldRazorpay(ctx.user.id)
      if (tokens) await saveRazorpayOAuth(dealerId, tokens)
      gatewayResult = tokens ? "connected" : "failed"
      await clearHeldRazorpay()
    } catch (error) {
      console.error(`onboarding razorpay connection failed: ${error instanceof Error ? error.name : "unknown"}`)
      gatewayResult = "failed"
    }
  }

  // Billing never blocks the showroom: the trial is already recorded on the dealer. If Razorpay is
  // unavailable the owner can add a payment method later.
  let checkout: TrialCheckout | null = null
  try {
    // The free plan never asks for a payment method.
    const plan = parsed.data.plan
    if (!isFreePlan(plan))
      checkout = await createTrialSubscription({
        dealerId,
        industry: parsed.data.industry,
        plan,
        cycle: parsed.data.billingCycle,
      })
  } catch (error) {
    console.error(
      `subscription setup failed for ${parsed.data.slug}: ${error instanceof Error ? error.message : "unknown"}`
    )
  }
  return { ok: true, url: tenantUrl(parsed.data.slug), checkout, gateway: gatewayResult }
}

/** "Find my Tany": maps a one-line business description to a product. Signed-in users only, rate limited. */
export async function findMyProduct(
  description: string
): Promise<
  | { ok: true; product: ProductKey; reason: string }
  | { ok: false; error: string }
> {
  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") return { ok: false, error: "Please sign in again." }
  const text = description.trim().slice(0, 300)
  if (text.length < 3) return { ok: false, error: "Tell us a little about your business." }
  if (!(await rateLimit(`recommend:${ctx.user.id}`, 15, 10 * 60_000)))
    return { ok: false, error: "Too many tries. Please wait a few minutes." }
  let rec
  try {
    rec = await recommendProduct(text)
  } catch (e) {
    if (e instanceof BrokenLinkError)
      return { ok: false, error: "We couldn't open that link. Check it, or describe your business in a sentence." }
    throw e
  }
  if (!rec) return { ok: false, error: "We could not match that. Try describing what you sell or do." }
  return { ok: true, ...rec }
}

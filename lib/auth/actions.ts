"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { AuthError } from "next-auth"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { unscopedDb } from "../db/client"
import { dealerUsers } from "../db/schema"
import { getDealerContext } from "./context"
import { ACTIVE_BUSINESS_COOKIE } from "./active-business"

import { signIn, signOut } from "./index"
import { rateLimit } from "../core/rate-limit"
import { safeNext } from "../core/login/ticket"
import { verifyFirebaseIdToken } from "./firebase"
import { findFirebaseUser, findPhoneUser } from "./firebase-user"
import { provenPhone } from "./whatsapp-otp"
import { DEV_BYPASS_COOKIE, isDevBypassEnabled } from "./dev-bypass"
import {
  LOCAL_LOGIN_COOKIE,
  ensureLocalDealerUser,
  isLocalPasswordLoginEnabled,
  localLoginCookieValue,
  localLoginPassword,
} from "./local-login"

export type EmailPasswordLoginState = { error?: string }

const emailPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
})

export type FirebaseSignInResult = { ok: true } | { ok: false; error: string }

/**
 * Whether a verified Firebase identity already has a dealer account here (a user who belongs to a dealership).
 * A user row without a dealership is an unfinished sign-up, so login offers "create account" instead.
 */
export async function firebaseAccountExists(idToken: string): Promise<boolean> {
  const identity = await verifyFirebaseIdToken(idToken)
  const user = identity ? await findFirebaseUser(identity) : null
  return user ? hasBusiness(user.id) : false
}

async function hasBusiness(userId: string): Promise<boolean> {
  const [membership] = await unscopedDb.select({ id: dealerUsers.userId }).from(dealerUsers).where(eq(dealerUsers.userId, userId)).limit(1)
  return Boolean(membership)
}

/** Exchanges a WhatsApp code's proof for an app session. `existing` is false for someone new to Tany, who goes to onboarding. */
export async function signInWithWhatsAppProof(proof: string): Promise<{ ok: true; existing: boolean } | { ok: false; error: string }> {
  const phone = await provenPhone(proof, "login")
  if (!phone) return { ok: false, error: "This code has expired. Ask for a new one." }
  const user = await findPhoneUser(phone)
  const existing = user ? await hasBusiness(user.id) : false
  try {
    await signIn("whatsapp", { proof, redirect: false })
    ;(await cookies()).delete(ACTIVE_BUSINESS_COOKIE)
    return { ok: true, existing }
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: "We could not sign you in. Please try again." }
    throw error
  }
}

/** Exchanges a Firebase ID token (from the browser SDK) for an app session. */
export async function signInWithFirebaseToken(idToken: string): Promise<FirebaseSignInResult> {
  try {
    await signIn("firebase", { idToken, redirect: false })
    // A new sign-in asks which product to open again.
    ;(await cookies()).delete(ACTIVE_BUSINESS_COOKIE)
    return { ok: true }
  } catch (error) {
    if (error instanceof AuthError) {
      return { ok: false, error: "We could not verify your sign-in. If you used email, confirm your email address first." }
    }
    throw error
  }
}

/**
 * Email + password for teammates whose owner set a password. Returns false for anyone else
 * (the caller then tries Firebase), so this never reveals whether an address exists.
 */
export async function signInTeammate(email: string, password: string): Promise<boolean> {
  const parsed = emailPasswordSchema.safeParse({ email, password })
  if (!parsed.success) return false
  if (!(await rateLimit(`teammate-login:${parsed.data.email}`, 10, 10 * 60_000, { failClosed: true }))) return false
  try {
    await signIn("teammate", { email: parsed.data.email, password: parsed.data.password, redirect: false })
    ;(await cookies()).delete(ACTIVE_BUSINESS_COOKIE)
    return true
  } catch (error) {
    if (error instanceof AuthError) return false
    throw error
  }
}

/** Dev only: open the in-memory demo dealer when Firebase is not configured. */
export async function openDevDemo() {
  if (!isDevBypassEnabled()) redirect("/login")
  ;(await cookies()).set(DEV_BYPASS_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/" })
  redirect("/dashboard")
}

export async function signInWithEmailPassword(
  _state: EmailPasswordLoginState,
  formData: FormData,
): Promise<EmailPasswordLoginState> {
  if (!isLocalPasswordLoginEnabled()) return { error: "Email login is only available in development." }

  const parsed = emailPasswordSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })
  if (!parsed.success) return { error: "Enter a valid email and password." }

  const wanted = safeNext(String(formData.get("next") ?? ""))
  const next = wanted === "/" ? "/dashboard" : wanted
  if (await signInTeammate(parsed.data.email, parsed.data.password)) redirect(next)

  if (parsed.data.password !== localLoginPassword()) return { error: "Incorrect password." }

  try {
    await ensureLocalDealerUser(parsed.data.email)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not prepare the local dealer account." }
  }

  const cookieStore = await cookies()
  cookieStore.delete(DEV_BYPASS_COOKIE)
  cookieStore.set(LOCAL_LOGIN_COOKIE, localLoginCookieValue(parsed.data.email), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  })
  redirect(next)
}

export async function signOutAction() {
  const cookieStore = await cookies()
  cookieStore.delete(DEV_BYPASS_COOKIE)
  cookieStore.delete(LOCAL_LOGIN_COOKIE)
  cookieStore.delete(ACTIVE_BUSINESS_COOKIE)
  await signOut({ redirectTo: "/login" })
}

/**
 * Opens one of the signed-in user's businesses, on its dashboard or its billing page. The id comes from the client, so it is only ever checked against the
 * user's own memberships (`businesses`); anything else is ignored and the chooser stays. (As a form action, `page` is the form's data.)
 */
export async function selectBusiness(businessId: string, page?: "billing" | "location" | FormData): Promise<void> {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  if (ctx.businesses?.some((b) => b.id === businessId)) {
    ;(await cookies()).set(ACTIVE_BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" })
    redirect(page === "billing" || page === "location" ? `/settings/${page}` : "/dashboard")
  }
  redirect("/choose-product")
}

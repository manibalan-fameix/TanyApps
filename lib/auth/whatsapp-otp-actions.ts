"use server"

import { headers } from "next/headers"

import { clientIp } from "../core/client-ip"
import { getDealerContext } from "./context"
import { type CheckOtpResult, type SendOtpResult, checkOtp, sendOtp } from "./whatsapp-otp"

/** A WhatsApp code for signing in. Anyone may ask; the limits are in sendOtp. */
export async function sendLoginOtp(phone: string): Promise<SendOtpResult> {
  return sendOtp(phone, "login", clientIp(await headers()))
}

/** A WhatsApp code that proves a business's contact number. Signed-in people only. */
export async function sendNumberOtp(phone: string): Promise<SendOtpResult> {
  if ((await getDealerContext()).status === "anonymous") return { ok: false, error: "Please sign in again." }
  return sendOtp(phone, "number", clientIp(await headers()))
}

/** Checks the typed code and answers a short proof, good only for what the code was asked for. */
export async function confirmOtp(challenge: string, code: string): Promise<CheckOtpResult> {
  return checkOtp(challenge, code)
}

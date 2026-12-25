"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { bookingText } from "@/lib/cabs/booking-copy"
import { WhatsAppVerify } from "./whatsapp-verify"
import { OtpRefused, type PhoneOtpClient, createDemoOtpClient, createFirebaseOtpClient, createWhatsAppOtpClient } from "@/lib/core/login/otp-client"
import { type FirebaseWebConfig, friendlyAuthError } from "@/lib/firebase/client"

type Lang = "en" | "ta"

/**
 * Phone, then a 6-digit code. On a shop that sends codes from its own WhatsApp number (`whatsapp`, Growth and up) the code comes on
 * WhatsApp and Tany pays for no SMS; the customer can still ask for an SMS code if WhatsApp does not reach them. Otherwise the code (invisible reCAPTCHA and App Check through Firebase), then the server swaps the proof for a one-minute
 * ticket for the business's own site and the browser goes there. Only +91 numbers are accepted, here and again on the server.
 */
export function OtpLogin({ config, emulator, appCheckSiteKey, host, state, next, lang, link, askName, demoPhones, whatsapp = false, waVerify = false }: { config: FirebaseWebConfig | null; emulator: string | null; appCheckSiteKey: string | null; host: string; state: string; next: string; lang: Lang; link?: string; askName?: boolean; /** Development only: numbers that use a fixed code instead of an SMS. */ demoPhones?: string[]; /** The shop sends codes from its own WhatsApp number. */ whatsapp?: boolean; /** "Verify with WhatsApp" (the customer sends a message, free) is offered first. */ waVerify?: boolean }) {
  const c = bookingText(lang)
  const t = { sending: c.loginWait, title: c.loginTitle, phone: c.loginPhone, send: c.loginSend, sent: c.loginSent, verify: c.loginVerify, checking: c.loginChecking, resend: c.loginResend, resendIn: c.loginResendIn, change: c.loginChange, bad: c.loginBad, fail: c.loginFail, off: c.loginOff }
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [code, setCode] = useState("")
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const running = useRef(false)
  // The customer asked for an SMS code, or WhatsApp could not be used for them.
  const [sms, setSms] = useState(false)
  const [smsOffered, setSmsOffered] = useState(false)
  // "Verify with WhatsApp" first, a code when the customer asks for one or WhatsApp verification is not available.
  const [mode, setMode] = useState<"wa" | "code">(waVerify ? "wa" : "code")

  const demo = demoPhones?.includes(`+91${phone}`) ?? false
  const onWhatsApp = whatsapp && !sms && !demo
  const otp = useMemo<PhoneOtpClient | null>(
    () =>
      demo ? createDemoOtpClient()
        : onWhatsApp ? createWhatsAppOtpClient(host)
          : config ? createFirebaseOtpClient({ config, emulator, appCheckSiteKey, container: () => document.getElementById("login-recaptcha") }) : null,
    [demo, onWhatsApp, host, config, emulator, appCheckSiteKey],
  )
  useEffect(() => () => otp?.reset(), [otp])
  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  async function run(fn: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setProblem(null)
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      if (e instanceof OtpRefused) {
        setProblem(e.message)
        if (e.off) setSmsOffered(true)
      } else setProblem(friendlyAuthError(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const sendCode = () =>
    run(async () => {
      if (!otp) throw new Error("off")
      if (!/^[6-9][0-9]{9}$/.test(phone)) return setProblem(t.bad)
      await otp.send(`+91${phone}`)
      setSent(true)
      setCode("")
      setCooldown(30)
    })

  /** Swaps a proof of the number for a ticket to the shop's site and goes there. False when that failed (the problem is shown). */
  async function signIn(provider: string, idToken: string): Promise<boolean> {
    const res = await fetch("/api/id/ticket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, idToken, host, state, next, link, ...(askName ? { name: name.trim() } : {}) }) })
    const data = (await res.json().catch(() => null)) as { ok: boolean; url?: string } | null
    if (!res.ok || !data?.ok || !data.url) {
      setProblem(res.status === 429 ? friendlyAuthError({ code: "auth/too-many-requests" }) : t.fail)
      return false
    }
    window.location.assign(data.url)
    return true
  }

  const confirmCode = (value = code) =>
    run(async () => {
      if (!otp || value.length !== 6) return
      await signIn(otp.name, await otp.confirm(value))
    })

  const useSms = () => {
    otp?.reset()
    setSms(true)
    setSmsOffered(false)
    setSent(false)
    setCode("")
    setCooldown(0)
    setProblem(null)
  }
  const smsButton = onWhatsApp && config && (smsOffered || sent) ? (
    <Button type="button" variant="ghost" className="w-fit self-center" onClick={useSms}>{c.loginSmsInstead}</Button>
  ) : null

  if (!config && !whatsapp && !waVerify) return <p className="text-center text-sm text-muted-foreground">{t.off}</p>

  const nameField = askName ? (
    <Field>
      <FieldLabel htmlFor="login-name">{c.yourName}</FieldLabel>
      <Input id="login-name" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="h-11 text-base" required />
    </Field>
  ) : null
  const nameMissing = Boolean(askName) && name.trim().length < 2
  const canUseCode = Boolean(config) || whatsapp

  if (mode === "wa")
    return (
      <FieldGroup>
        {nameField}
        <Field>
          <WhatsAppVerify
            host={host}
            lang={lang}
            disabled={nameMissing}
            onProof={async (proof) => {
              setProblem(null)
              return signIn("whatsapp", proof)
            }}
            onUnavailable={(message) => {
              setProblem(canUseCode ? null : message)
              if (canUseCode) setMode("code")
            }}
          />
        </Field>
        {problem ? <p role="alert" className="text-center text-sm text-destructive">{problem}</p> : null}
        {canUseCode ? <Button type="button" variant="ghost" className="w-fit self-center" onClick={() => { setProblem(null); setMode("code") }}>{c.loginUseCode}</Button> : null}
      </FieldGroup>
    )

  return (
    <FieldGroup>
      <div id="login-recaptcha" />
      {sent ? (
        <>
          <Field>
            <FieldLabel htmlFor="login-otp">{onWhatsApp ? c.loginSentWa : t.sent} +91 {phone}</FieldLabel>
            <InputOTP id="login-otp" maxLength={6} containerClassName="w-full" value={code} onChange={setCode} onComplete={confirmCode} autoFocus>
              <InputOTPGroup className="w-full">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} className="h-11 flex-1" />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </Field>
          <Field>
            <Button type="button" className="h-11 text-base" disabled={busy || code.length !== 6} onClick={() => confirmCode()}>
              {busy ? t.checking : t.verify}
            </Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline underline-offset-4" onClick={() => { otp?.reset(); setSent(false) }}>
                {t.change}
              </button>
              <button type="button" className="underline underline-offset-4 disabled:text-muted-foreground disabled:no-underline" disabled={cooldown > 0 || busy} onClick={sendCode}>
                {cooldown > 0 ? `${t.resendIn} ${cooldown}s` : t.resend}
              </button>
            </div>
          </Field>
        </>
      ) : (
        <>
          {nameField}
          <Field>
            <FieldLabel htmlFor="login-phone">{t.phone}</FieldLabel>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">+91</span>
              <Input id="login-phone" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} className="h-11 text-base" />
            </div>
          </Field>
          <Field>
            <Button type="button" className="h-11 text-base" disabled={busy || phone.length !== 10 || (askName && name.trim().length < 2)} onClick={sendCode}>
              {busy ? t.sending : onWhatsApp ? c.loginSendWa : t.send}
            </Button>
          </Field>
        </>
      )}
      {problem ? (
        <p role="alert" className="text-center text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      {smsButton}
      {waVerify && !sent ? <Button type="button" variant="ghost" className="w-fit self-center" onClick={() => { setProblem(null); setMode("wa") }}>{c.verifyWa}</Button> : null}
    </FieldGroup>
  )
}

"use client"

import { CheckmarkCircle01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useRef, useState } from "react"

import { verifyDealerPhone } from "@/app/(admin)/onboarding/actions"
import { confirmOtp, sendNumberOtp } from "@/lib/auth/whatsapp-otp-actions"
import type { IndustryKey } from "@/lib/verticals/keys"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useIsMobile } from "@/hooks/use-mobile"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp"

const RESEND_SECONDS = 30

/**
 * The number buyers call, proved by a 6-digit code. The code goes out on WhatsApp; the proof it earns is
 * checked on the server, which records the number. Nothing here is trusted on its own.
 */
export function PhoneVerify({
  phone,
  onPhone,
  verified,
  onVerified,
  error,
  industry,
  notice,
  verify,
}: {
  phone: string
  onPhone: (phone: string) => void
  /** The 10 digits already proved, or "". */
  verified: string
  onVerified: (phone: string) => void
  error?: string
  industry: IndustryKey
  notice?: string
  /** Checks the proof on the server. Defaults to onboarding's; Settings passes its own, for a business that already exists. */
  verify?: (proof: string) => Promise<{ ok: true; phone: string; notice?: string } | { ok: false; error: string }>
}) {
  const [editing, setEditing] = useState(false)
  // Set once a code is on its way: the signed challenge the server checks the typed code against.
  const [challenge, setChallenge] = useState<string | null>(null)
  const [local, setLocal] = useState(false)
  const [code, setCode] = useState("")
  const [cooldown, setCooldown] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(notice ?? null)
  const [problem, setProblem] = useState<string | null>(null)
  const running = useRef(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  async function run(fn: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setProblem(null)
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      console.error(e)
      setProblem("Something went wrong. Please try again.")
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const sendCode = () =>
    run(async () => {
      const sent = await sendNumberOtp(phone)
      if (!sent.ok) return setProblem(sent.error)
      setChallenge(sent.challenge)
      setLocal(sent.local === true)
      setCode("")
      setCooldown(RESEND_SECONDS)
    })

  const confirmCode = (value = code) =>
    run(async () => {
      if (!challenge || value.length !== 6) return
      const checked = await confirmOtp(challenge, value)
      if (!checked.ok) {
        setCode("")
        return setProblem(checked.error)
      }
      const res = await (verify ? verify(checked.proof) : verifyDealerPhone(checked.proof, industry))
      if (!res.ok) {
        // The code was right but the number was refused: close the popup and show why under the phone field.
        setChallenge(null)
        return setProblem(res.error)
      }
      onVerified(res.phone)
      setMessage(res.notice ?? null)
      setChallenge(null)
      setEditing(false)
    })

  const isMobile = useIsMobile()
  const onOtpOpenChange = (open: boolean) => {
    if (!open) setChallenge(null)
  }
  const otpDescription = local
    ? "Local test: WhatsApp is not set up here, so the code is in the server log."
    : `We sent a code on WhatsApp to +91 ${phone}.`
  const otpBody = (
    <>
      <InputOTP
        id="phone-otp"
        maxLength={6}
        containerClassName="w-full"
        value={code}
        onChange={setCode}
        onComplete={confirmCode}
        autoFocus
      >
        <InputOTPGroup className="w-full">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <InputOTPSlot key={i} index={i} className="h-12 flex-1" />
          ))}
        </InputOTPGroup>
      </InputOTP>
      {problem ? (
        <Alert variant="destructive" className="w-full min-w-0">
          <AlertDescription className="[overflow-wrap:anywhere]">{problem}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        className="w-full"
        disabled={busy || code.length !== 6}
        onClick={() => confirmCode()}
      >
        {busy ? "Checking..." : "Verify number"}
      </Button>
      <div className="mt-3 flex w-full justify-between text-sm">
        <button
          type="button"
          className="text-muted-foreground underline underline-offset-4"
          onClick={() => setChallenge(null)}
        >
          Change number
        </button>
        <button
          type="button"
          className="underline underline-offset-4 disabled:text-muted-foreground disabled:no-underline"
          disabled={cooldown > 0 || busy}
          onClick={sendCode}
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </>
  )

  if (verified && phone === verified && !editing) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2">
          <HugeiconsIcon
            icon={CheckmarkCircle01Icon}
            strokeWidth={2}
            className="size-5 shrink-0 text-primary"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">+91 {phone}</p>
            <p className="text-xs text-muted-foreground">
              Verified. Customers will call this number.
            </p>
            {message ? (
              <p className="text-xs text-muted-foreground">{message}</p>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setEditing(true)}
          >
            Change
          </Button>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {!challenge ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">+91</span>
          <Input
            id="phone"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={10}
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => onPhone(e.target.value.replace(/\D/g, ""))}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy || phone.length !== 10}
            onClick={sendCode}
          >
            {busy ? "Sending..." : "Send code"}
          </Button>
        </div>
      ) : null}
      {!challenge && !verify ? (
        <p className="text-xs text-muted-foreground">We use this number to send your code and account updates on WhatsApp.</p>
      ) : null}
      {isMobile ? (
        <Sheet open={!!challenge} onOpenChange={onOtpOpenChange}>
          <SheetContent side="bottom" className="rounded-t-2xl pb-6">
            <SheetHeader>
              <SheetTitle>Enter the 6-digit WhatsApp code</SheetTitle>
              <SheetDescription>{otpDescription}</SheetDescription>
            </SheetHeader>
            <div className="flex w-full min-w-0 flex-col items-center gap-3 px-4">
              {otpBody}
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={!!challenge} onOpenChange={onOtpOpenChange}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Enter the 6-digit WhatsApp code</DialogTitle>
              <DialogDescription>{otpDescription}</DialogDescription>
            </DialogHeader>
            <div className="flex w-full min-w-0 flex-col items-center gap-3">
              {otpBody}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {message && !problem && !challenge ? (
        <p className="text-xs text-muted-foreground">{message}</p>
      ) : null}
      {(challenge ? error : (problem ?? error)) ? (
        <Alert variant="destructive">
          <AlertDescription>
            {challenge ? error : (problem ?? error)}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}

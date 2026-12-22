"use client"

import QRCode from "qrcode"
import { useEffect, useRef, useState } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { bookingText } from "@/lib/cabs/booking-copy"

type Lang = "en" | "ta"
type Started = { challenge: string; code: string; number: string; sender: string; link: string; expiresAt: string }

const POLL_MS = 2000

/**
 * "Verify with WhatsApp" (lib/auth/whatsapp-verify.ts): the customer sends one prepared WhatsApp message and this page, checking
 * every two seconds, signs them in once it arrives. Free for everyone. On a phone the button opens WhatsApp; on a computer a QR code
 * opens it on the customer's phone. `onProof` finishes the sign-in; `onUnavailable` falls back to a code.
 */
export function WhatsAppVerify({ host, lang, disabled, onProof, onUnavailable }: { host: string; lang: Lang; disabled: boolean; onProof: (proof: string) => Promise<boolean>; onUnavailable: (message: string) => void }) {
  const c = bookingText(lang)
  const [started, setStarted] = useState<Started | null>(null)
  const [qr, setQr] = useState("")
  const [state, setState] = useState<"idle" | "starting" | "waiting" | "done" | "expired">("idle")
  const [problem, setProblem] = useState<string | null>(null)
  const finishing = useRef(false)

  const call = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/id/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ host, ...payload }) })
    return (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string; off?: boolean; state?: string; proof?: string } & Partial<Started>) | null
  }

  const start = async () => {
    setProblem(null)
    setState("starting")
    const data = await call({ action: "start" })
    if (!data?.ok || !data.challenge || !data.link) {
      setState("idle")
      if (data?.off) return onUnavailable(data.error ?? c.loginFail)
      return setProblem(data?.error ?? c.loginFail)
    }
    const next = { challenge: data.challenge, code: data.code ?? "", number: data.number ?? "", sender: data.sender ?? "", link: data.link, expiresAt: data.expiresAt ?? "" }
    setStarted(next)
    setState("waiting")
    QRCode.toDataURL(next.link, { margin: 1, width: 192 }).then(setQr, () => setQr(""))
  }

  // Ask the server whether the message has arrived, while this page is open and the code is alive.
  useEffect(() => {
    if (state !== "waiting" || !started) return
    let stop = false
    const tick = async () => {
      if (stop || document.visibilityState === "hidden") return
      if (started.expiresAt && Date.parse(started.expiresAt) < Date.now()) return setState("expired")
      const data = await call({ action: "check", challenge: started.challenge }).catch(() => null)
      if (stop || !data?.ok) return
      if (data.state === "expired") return setState("expired")
      if (data.state === "verified" && data.proof && !finishing.current) {
        finishing.current = true
        setState("done")
        try {
          // The sign-in did not go through (the page shows why): start again with a new message.
          if (!(await onProof(data.proof))) setState("idle")
        } finally {
          finishing.current = false
        }
      }
    }
    const id = setInterval(tick, POLL_MS)
    // Coming back from WhatsApp: check at once rather than wait for the next tick.
    const back = () => void tick()
    document.addEventListener("visibilitychange", back)
    return () => {
      stop = true
      clearInterval(id)
      document.removeEventListener("visibilitychange", back)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, started])

  if (state === "idle" || state === "starting")
    return (
      <div className="flex flex-col gap-2">
        <Button type="button" className="h-11 text-base" disabled={disabled || state === "starting"} onClick={start}>
          {state === "starting" ? c.loginWait : c.verifyWa}
        </Button>
        <p className="text-center text-xs text-muted-foreground">{c.verifyWaNote}</p>
        {problem ? <p role="alert" className="text-center text-sm text-destructive">{problem}</p> : null}
      </div>
    )

  if (state === "expired")
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-sm text-muted-foreground">{c.verifyWaExpired}</p>
        <Button type="button" className="h-11 w-full text-base" onClick={start}>{c.verifyWaRetry}</Button>
      </div>
    )

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">{c.verifyWaSendThis.replace("{sender}", started?.sender ?? "").replace("{number}", started?.number ?? "")}</p>
      <p className="rounded-lg bg-muted px-3 py-2 text-center font-mono text-lg font-semibold tracking-widest">{started?.code}</p>
      <a href={started?.link} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: "h-11 text-base" })}>
        {c.verifyWaOpen}
      </a>
      {qr ? (
        <div className="hidden flex-col items-center gap-1 md:flex">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="" width={160} height={160} className="rounded-md" />
          <p className="text-center text-xs text-muted-foreground">{c.verifyWaScan}</p>
        </div>
      ) : null}
      <p role="status" aria-live="polite" className="text-center text-sm text-muted-foreground">{state === "done" ? c.verifyWaDone : c.verifyWaWaiting}</p>
    </div>
  )
}

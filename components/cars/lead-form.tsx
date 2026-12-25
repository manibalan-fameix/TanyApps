"use client"

import { useState, useTransition } from "react"

import { sendLead } from "@/app/(tenant)/sites/[dealer]/[carSlug]/actions"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"

type Kind = "test_drive" | "enquiry"

const TEXT: Record<Kind, { button: string; title: string; about: string; send: string; sent: string }> = {
  test_drive: {
    button: "Book a test drive",
    title: "Book a test drive",
    about: "Choose when you would like to come. The dealer will call you to confirm.",
    send: "Request test drive",
    sent: "Thank you. The dealer has your request and will call you to confirm the time.",
  },
  enquiry: {
    button: "Ask about this car",
    title: "Ask about this car",
    about: "Write your question and leave your number. The dealer will contact you with the answer.",
    send: "Ask the dealer",
    sent: "Thank you. The dealer has your number and will contact you soon.",
  },
}

/** A button on a car's page that opens a short form. What the buyer sends goes to the dealer's Leads. */
export function LeadForm({ kind, carSlug, carTitle, dealerName, hours, themeVars, className }: { kind: Kind; carSlug: string; carTitle: string; dealerName: string; /** "Mon to Sat, 10 am to 7 pm", when the showroom has set its hours. */ hours: string | null; /** Pop-ups open outside the themed page, so they carry the showroom's colours themselves. */ themeVars: React.CSSProperties; className?: string }) {
  const t = TEXT[kind]
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [sent, setSent] = useState(false)
  const [v, setV] = useState({ name: "", phone: "", date: "", time: "", message: "" })
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    start(async () => {
      setErr(null)
      const res = await sendLead(kind === "enquiry" ? { kind, carSlug, name: v.name, phone: v.phone, message: v.message } : { kind, carSlug, name: v.name, phone: v.phone, date: v.date, time: v.time }).catch(() => ({ ok: false as const, error: "Could not send. Check your connection and try again.", field: undefined }))
      if (res.ok) return setSent(true)
      setErr({ field: res.field, message: res.error })
      if (!res.field) toast.error(res.error)
    })
  }

  const field = (key: keyof typeof v, label: string, props: React.ComponentProps<typeof Input>) => {
    const bad = err?.field === key ? err.message : undefined
    const id = `lead-${kind}-${key}`
    return (
      <Field data-invalid={Boolean(bad)}>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input id={id} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} aria-invalid={Boolean(bad)} {...props} />
        {bad ? <FieldError>{bad}</FieldError> : null}
      </Field>
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setSent(false)
          setErr(null)
        }
      }}
    >
      <DialogTrigger render={<Button size="lg" variant={kind === "test_drive" ? "default" : "outline"} className={className} />}>{t.button}</DialogTrigger>
      <DialogContent style={themeVars}>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{sent ? carTitle : `${carTitle}. ${t.about}`}</DialogDescription>
        </DialogHeader>
        {sent ? (
          <div className="grid gap-4" role="status">
            <p className="text-sm">{t.sent}</p>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <FieldGroup>
              {field("name", "Your name", { autoComplete: "name", maxLength: 60 })}
              {field("phone", "Mobile number", { type: "tel", autoComplete: "tel" })}
              {kind === "test_drive" ? (
                <div className="grid gap-2">
                  <div className="grid grid-cols-2 items-start gap-3">
                    {field("date", "Date", { type: "date" })}
                    {field("time", "Time", { type: "time" })}
                  </div>
                  {hours ? <FieldDescription>Open {hours}</FieldDescription> : null}
                </div>
              ) : (
                <Field data-invalid={err?.field === "message"}>
                  <FieldLabel htmlFor="lead-enquiry-message">Your question (optional)</FieldLabel>
                  <Textarea id="lead-enquiry-message" rows={3} maxLength={600} value={v.message} onChange={(e) => setV({ ...v, message: e.target.value })} aria-invalid={err?.field === "message"} />
                  {err?.field === "message" ? <FieldError>{err.message}</FieldError> : null}
                </Field>
              )}
              <FieldDescription>By sending this, you agree that {dealerName} can call or message you about this car.</FieldDescription>
              <Button type="submit" disabled={pending}>{pending ? "Sending..." : t.send}</Button>
            </FieldGroup>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

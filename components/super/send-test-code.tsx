"use client"

import { useRouter } from "next/navigation"
import { type FormEvent, useState, useTransition } from "react"

import { sendTestOtp } from "@/app/(super)/super/otp-access/actions"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { toast } from "@/lib/toast"
import { SentIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

/** Sends one real code to a number the Tany team types, to check the sender end to end. */
export function SendTestCode() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    start(async () => {
      try {
        const result = await sendTestOtp(phone)
        if (!result.ok) return setError(result.error)
        toast.success(result.local ? "WhatsApp is not set up here, so the code is in the server log." : "Test code sent. It should arrive on WhatsApp in a few seconds.")
        setOpen(false)
        router.refresh()
      } catch {
        setError("Could not send the code. Please try again.")
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setError(null)
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>Send test code</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
          <DialogHeader>
            <DialogTitle>Send a test code</DialogTitle>
            <DialogDescription>Sends a real WhatsApp message, exactly as a vendor gets it. The code cannot be used to sign in.</DialogDescription>
          </DialogHeader>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="test-code-phone">Mobile number</FieldLabel>
            <Input
              id="test-code-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              placeholder="10-digit mobile number"
              value={phone}
              aria-invalid={error ? true : undefined}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(-10))}
            />
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={pending || phone.length !== 10}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />
              {pending ? "Sending…" : "Send code"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

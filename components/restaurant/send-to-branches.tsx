"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

import { type BranchPreview, previewBranches, sendToBranch } from "@/app/(admin)/(shell)/menu/branch-actions"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { SEND_BATCH, type SendOptions } from "@/lib/dealers/branch-send"
import { toast } from "@/lib/toast"
import { SentIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const OPTIONS: { key: keyof SendOptions; label: string; hint: string }[] = [
  { key: "prices", label: "Prices", hint: "Price, original price and sizes." },
  { key: "details", label: "Details", hint: "Name, description, photo, category and product facts." },
  { key: "addMissing", label: "Add missing ones", hint: "Also add those the branch does not have yet." },
]

function summary(p: BranchPreview): string {
  const parts = [
    p.change ? `${p.change} will change` : "",
    p.add ? `${p.add} will be added` : "",
    p.unchanged ? `${p.unchanged} already the same` : "",
    p.missing ? `${p.missing} not in this branch` : "",
    p.unclear.length ? `skipped, more than one match: ${p.unclear.join(", ")}` : "",
  ].filter(Boolean)
  return `${parts.join(" · ")}.`
}

/** Sends the chosen products' prices or details from the open branch to others. Shows what would happen in each before anything does. */
export function SendToBranches({ ids, itemsNoun, onClose }: { /** Null while closed. */ ids: string[] | null; /** "3 dishes", or the one product's name. */ itemsNoun: string; onClose: () => void }) {
  return (
    <Sheet open={ids !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Send to branches</SheetTitle>
          <SheetDescription className="wrap-anywhere">{itemsNoun}. Stock, sold out and bestseller stay as they are in each branch.</SheetDescription>
        </SheetHeader>
        {ids ? <SendForm key={ids.join()} ids={ids} onClose={onClose} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function SendForm({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const router = useRouter()
  const [options, setOptions] = useState<SendOptions>({ prices: true, details: false, addMissing: false })
  const [found, setFound] = useState<{ for: SendOptions; branches: BranchPreview[] } | { for: SendOptions; error: string } | null>(null)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [sending, setSending] = useState(false)
  const nothing = !options.prices && !options.details && !options.addMissing

  useEffect(() => {
    if (nothing) return
    let stale = false
    void previewBranches(ids, options)
      .catch(() => ({ ok: false as const, error: "Could not check your branches. Try again." }))
      .then((r) => { if (!stale) setFound(r.ok ? { for: options, branches: r.branches } : { for: options, error: r.error }) })
    return () => { stale = true }
  }, [ids, options, nothing])

  // Only an answer to the choices on screen counts.
  const current = !nothing && found?.for === options ? found : null
  const branches = current && "branches" in current ? current.branches : null
  const can = (b: BranchPreview) => !b.problem && b.change + b.add > 0
  const chosen = branches?.filter((b) => can(b) && !off.has(b.id)) ?? []

  const send = async () => {
    setSending(true)
    const failed: string[] = []
    const sent: string[] = []
    for (const b of chosen) {
      let error: string | null = null
      for (let i = 0; i < ids.length && !error; i += SEND_BATCH) {
        const res = await sendToBranch(b.id, ids.slice(i, i + SEND_BATCH), options).catch(() => ({ ok: false as const, error: "Could not reach the server." }))
        if (!res.ok) error = res.error
      }
      if (error) failed.push(`${b.name}: ${error}`)
      else sent.push(b.name)
    }
    setSending(false)
    router.refresh()
    if (sent.length) toast.success(`Sent to ${sent.join(", ")}.`)
    if (!failed.length) return onClose()
    toast.error(failed.join(" "))
    // Part of it may have arrived, so check again.
    setOptions({ ...options })
  }

  return (
    <>
      <FieldGroup className="px-6">
        <FieldSet>
          <FieldLegend variant="label">What to send</FieldLegend>
          {OPTIONS.map((o) => (
            <Field key={o.key} orientation="horizontal">
              <Checkbox id={`send-${o.key}`} checked={options[o.key]} disabled={sending} onCheckedChange={(on) => setOptions({ ...options, [o.key]: on === true })} />
              <FieldContent>
                <FieldLabel htmlFor={`send-${o.key}`}>{o.label}</FieldLabel>
                <FieldDescription>{o.hint}</FieldDescription>
              </FieldContent>
            </Field>
          ))}
        </FieldSet>
        <FieldSet>
          <FieldLegend variant="label">Branches</FieldLegend>
          {branches?.map((b) => (
            <Field key={b.id} orientation="horizontal">
              <Checkbox
                id={`send-to-${b.id}`}
                checked={can(b) && !off.has(b.id)}
                disabled={sending || !can(b)}
                onCheckedChange={(on) => setOff((s) => { const next = new Set(s); if (on === true) next.delete(b.id); else next.add(b.id); return next })}
              />
              <FieldContent>
                <FieldLabel htmlFor={`send-to-${b.id}`}>{b.name}</FieldLabel>
                <FieldDescription className="wrap-anywhere">
                  {summary(b)}
                  {b.problem ? ` ${b.problem}` : ""}
                  {b.erp ? " Its billing software also sets prices and may change them back." : ""}
                </FieldDescription>
              </FieldContent>
            </Field>
          ))}
          {branches ? null : (
            <p role="status" className="text-sm text-muted-foreground">{nothing ? "Choose what to send." : current && "error" in current ? current.error : "Checking your branches..."}</p>
          )}
        </FieldSet>
        <p className="text-sm text-muted-foreground">Products are matched by barcode, or by the same name.</p>
      </FieldGroup>
      <SheetFooter>
        <Button disabled={sending || chosen.length === 0} onClick={() => void send()}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />
          {sending ? "Sending..." : chosen.length > 1 ? `Send to ${chosen.length} branches` : chosen.length === 1 ? `Send to ${chosen[0].name}` : "Send"}
        </Button>
      </SheetFooter>
    </>
  )
}

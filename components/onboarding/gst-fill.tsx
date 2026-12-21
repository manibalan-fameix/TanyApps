"use client"

import { useState, useTransition } from "react"

import { findGstDetails } from "@/app/(admin)/onboarding/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type GstDetails, cleanGstin, isValidGstin } from "@/lib/gst/gstin"
import type { IndustryKey } from "@/lib/verticals/keys"

/**
 * "Have GST? Paste it": the GST register fills in the business name, address and city, which the owner can still change.
 * Optional, because many small shops have no GST number.
 */
export function GstFill({
  industry,
  found,
  onFound,
}: {
  industry: IndustryKey
  found: GstDetails | null
  onFound: (details: GstDetails | null) => void
}) {
  const [value, setValue] = useState(found?.gstin ?? "")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const lookUp = () => {
    const gstin = cleanGstin(value)
    // A typo is caught here, before a paid lookup.
    if (!isValidGstin(gstin)) {
      setError("That GST number is not right. It has 15 letters and numbers, like 33ABCDE1234F1Z5.")
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await findGstDetails(gstin, industry)
      if (result.ok) onFound(result.details)
      else setError(result.error)
    })
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor="gstin">GST number (optional)</Label>
      <div className="flex items-center gap-2">
        <Input
          id="gstin"
          value={value}
          placeholder="33ABCDE1234F1Z5"
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setValue(e.target.value.toUpperCase())
            setError(null)
            // A different number no longer matches what was filled in.
            if (found && cleanGstin(e.target.value) !== found.gstin) onFound(null)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              lookUp()
            }
          }}
        />
        <Button type="button" variant="outline" onClick={lookUp} disabled={pending || value.trim() === ""}>
          {pending ? "Finding..." : "Fill in"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : found ? (
        <p className="text-sm text-muted-foreground">
          Filled in from GST: <span className="font-medium text-foreground">{found.legalName}</span>
          {found.city ? `, ${found.city}` : ""}. Change anything below if it is not right.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Paste it and we fill in your details. No GST? Skip this.</p>
      )}
      {/* The notice at collection the DPDP Act asks for: what is fetched, why, and who sees it. */}
      <p className="text-xs text-muted-foreground">
        We fetch your registration from the government GST register to fill in your details and for your invoices. It is stored encrypted
        and only you can see it (Tany sees your GST number alone, to bill you). Delete it any time in Settings, GST details.
      </p>
    </div>
  )
}

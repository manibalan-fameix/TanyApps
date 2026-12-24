"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { addGst, refreshGst, removeGst, type GstResult } from "@/app/(admin)/(shell)/settings/gst/actions"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cleanGstin, isValidGstin } from "@/lib/gst/gstin"
import { toast } from "@/lib/toast"
import { Add01Icon, RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

function useRun() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (action: () => Promise<GstResult>, done: string, onError?: (e: string) => void) =>
    start(async () => {
      const result = await action()
      if (result.ok) {
        toast.success(done)
        router.refresh()
      } else if (onError) onError(result.error)
      else toast.error(result.error)
    })
  return { pending, run }
}

/** Adds a GST number to a business that has none: one paid lookup, then the record is saved encrypted. */
export function GstAddForm() {
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | null>(null)
  const { pending, run } = useRun()
  const submit = () => {
    const gstin = cleanGstin(value)
    if (!isValidGstin(gstin)) return setError("That GST number is not right. It has 15 letters and numbers, like 33ABCDE1234F1Z5.")
    setError(null)
    run(() => addGst(gstin), "GST details saved.", setError)
  }
  return (
    <form
      className="grid w-full max-w-sm gap-2 text-left"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Label htmlFor="gstin">GST number</Label>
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
          }}
        />
        <Button type="submit" size="sm" disabled={pending || value.trim() === ""}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
          {pending ? "Finding..." : "Add"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  )
}

/** Look the saved number up again, or delete the record. */
export function GstRecordActions({ gstin }: { gstin: string }) {
  const { pending, run } = useRun()
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(refreshGst, "GST details updated from the GST register.")}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />
        {pending ? "Working..." : "Refresh from GST"}
      </Button>
      <AlertDialog>
        <AlertDialogTrigger render={<Button type="button" variant="destructive" size="sm" disabled={pending} />}>Delete GST details</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the GST details for {gstin}?</AlertDialogTitle>
            <AlertDialogDescription>
              Tany removes them from your business straight away. Your name, city and storefront stay as they are. You can add the number again
              later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => run(removeGst, "GST details deleted.")}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

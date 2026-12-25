"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

/**
 * A button that runs a bound server action, then refreshes the page. Failures show as a toast. With `confirm` it asks first in
 * the page's own dialog: the browser's confirm() can be switched off ("prevent this page from creating additional dialogs"),
 * after which it answers no without showing anything and the button seems dead.
 */
export function ActionButton({
  action,
  children,
  variant = "outline",
  confirm,
  confirmLabel = "Yes, go ahead",
  success,
  size = "sm",
  className,
}: {
  action: () => Promise<{ ok: true } | { ok: false; error: string }>
  children: React.ReactNode
  variant?: "default" | "outline" | "ghost" | "destructive"
  confirm?: string
  /** The dialog's button, such as "Send out" or "Cancel order". */
  confirmLabel?: string
  success?: string
  size?: "sm" | "lg"
  className?: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [asking, setAsking] = useState(false)
  const run = () =>
    start(async () => {
      const res = await action()
      if (res.ok) {
        if (success) toast.success(success)
        router.refresh()
      } else toast.error(res.error)
    })
  return (
    <>
      <Button type="button" size={size} className={className} variant={variant} disabled={pending} onClick={() => (confirm ? setAsking(true) : run())}>
        {children}
      </Button>
      {confirm ? (
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirm}</AlertDialogTitle>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button
                type="button"
                variant={variant === "destructive" ? "destructive" : "default"}
                onClick={() => {
                  setAsking(false)
                  run()
                }}
              >
                {confirmLabel}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  )
}

"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { cancelTableBooking } from "@/app/(tenant)/sites/[dealer]/book-table/actions"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { forgetTable } from "@/lib/tables/recent"
import { toast } from "@/lib/toast"

/** A guest gives up their table, after being asked once. */
export function CancelTable({ code, themeVars }: { code: string; themeVars: React.CSSProperties }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const cancel = () =>
    start(async () => {
      const res = await cancelTableBooking(code)
      setOpen(false)
      if (!res.ok) return void toast.error(res.error)
      forgetTable(code)
      toast.success("Booking cancelled.")
      router.refresh()
    })
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="ghost" size="lg" />}>Cancel booking</AlertDialogTrigger>
      <AlertDialogContent style={themeVars}>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this booking?</AlertDialogTitle>
          <AlertDialogDescription>Your table will be offered to other guests.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={cancel}>{pending ? "Cancelling..." : "Cancel booking"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

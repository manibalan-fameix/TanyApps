"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { Calendar03Icon, CalendarSyncIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { linkCalendar, makeCalendarLink, syncLinkedCalendar, unlinkCalendar } from "@/lib/experts/actions"
import { toast } from "@/lib/toast"

type Result = { ok: true } | { ok: false; error: string }
const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })

/** Both directions of the calendar link: the owner's own events keep them from being booked, and bookings show in their calendar app. */
export function CalendarLinks({ feedUrl, linked, disabled }: { feedUrl: string | null; linked: { connected: boolean; checkedAt: string | null; error: string | null }; disabled: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [address, setAddress] = useState("")
  const [asking, setAsking] = useState<"replace" | "disconnect" | null>(null)
  const run = (action: () => Promise<Result>, success: string, after?: () => void) =>
    start(async () => {
      const res = await action()
      if (res.ok) {
        toast.success(success)
        after?.()
      } else toast.error(res.error)
      router.refresh()
    })
  const webcal = feedUrl?.replace(/^https?:/, "webcal:")

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HugeiconsIcon icon={CalendarSyncIcon} strokeWidth={2} className="size-5 text-primary" />
            Use my calendar
            {linked.connected ? <Badge variant={linked.error ? "destructive" : "secondary"}>{linked.error ? "Needs attention" : "Connected"}</Badge> : null}
          </CardTitle>
          <CardDescription>When you are busy in your own Google, Apple or Outlook calendar, customers cannot book that time.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          {linked.connected ? (
            <>
              <p className={linked.error ? "text-destructive" : "text-muted-foreground"}>{linked.error ?? `Last checked ${linked.checkedAt ? when.format(new Date(linked.checkedAt)) : "just now"}. It is checked again whenever a customer picks a time.`}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={pending} onClick={() => run(syncLinkedCalendar, "Calendar checked.")}>{pending ? "Checking..." : "Check now"}</Button>
                <Button variant="ghost" size="sm" disabled={pending || disabled} onClick={() => setAsking("disconnect")}>Disconnect</Button>
              </div>
            </>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor="cl-address">Secret calendar address</FieldLabel>
                <Input id="cl-address" value={address} disabled={disabled} autoComplete="off" spellCheck={false} placeholder="https://calendar.google.com/calendar/ical/..." onChange={(e) => setAddress(e.target.value)} />
                <FieldDescription>We keep only the times you are busy. Titles, places and guests are never saved.</FieldDescription>
              </Field>
              <Button className="w-fit" disabled={pending || disabled || !address.trim()} onClick={() => run(() => linkCalendar(address), "Calendar connected.", () => setAddress(""))}>{pending ? "Connecting..." : "Connect calendar"}</Button>
              <details>
                <summary className="cursor-pointer font-medium">Where do I find it in Google Calendar?</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                  <li>Open calendar.google.com on a computer.</li>
                  <li>Point at your calendar on the left, press the three dots, then Settings and sharing.</li>
                  <li>Scroll to Integrate calendar.</li>
                  <li>Copy &quot;Secret address in iCal format&quot; and paste it here.</li>
                </ol>
              </details>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} className="size-5 text-primary" />
            See bookings in my calendar
          </CardTitle>
          <CardDescription>Every booking shows in your calendar app with the customer&apos;s name, phone and address.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          {feedUrl ? (
            <>
              <div className="flex flex-wrap gap-2">
                <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal!)}`} target="_blank" rel="noreferrer" className={buttonVariants()}>Add to Google Calendar</a>
                <a href={webcal} className={buttonVariants({ variant: "outline" })}>Add to iPhone or Mac</a>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(feedUrl)
                    toast.success("Link copied.")
                  }}
                >
                  Copy link
                </Button>
              </div>
              <p className="text-muted-foreground">Keep this link private: anyone who has it can see your customers&apos; details. Google can take several hours to show a new booking, so use the Calendar page here for today&apos;s work.</p>
              <Button variant="ghost" size="sm" className="w-fit" disabled={pending || disabled} onClick={() => setAsking("replace")}>Replace link</Button>
            </>
          ) : (
            <Button className="w-fit" disabled={pending || disabled} onClick={() => run(makeCalendarLink, "Your calendar link is ready.")}>{pending ? "Creating..." : "Create my calendar link"}</Button>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "replace" ? "Replace the link?" : "Disconnect your calendar?"}</AlertDialogTitle>
            <AlertDialogDescription>{asking === "replace" ? "The old link stops working at once. Add the new one to your calendar app again." : "Customers can then book times when you are busy in your own calendar."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={() => (asking === "replace" ? run(makeCalendarLink, "New link ready.", () => setAsking(null)) : run(unlinkCalendar, "Calendar disconnected.", () => setAsking(null)))}
            >
              {asking === "replace" ? "Replace link" : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

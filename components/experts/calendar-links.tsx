"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { Add01Icon, Calendar03Icon, CalendarSyncIcon, Copy01Icon, Link04Icon, RefreshIcon, Unlink03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { GoogleIcon } from "@/components/auth/social-icons"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { linkCalendar, makeCalendarLink, syncLinkedCalendar, unlinkCalendar } from "@/lib/experts/actions"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

type Result = { ok: true } | { ok: false; error: string }
const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })

/** Leaves for Google's account list, so it is a plain link, not a page of this app. */
const CONNECT_GOOGLE = "/api/calendar/google/start"

/** Both directions of the calendar link: the owner's own events keep them from being booked, and bookings show in their calendar app. */
export function CalendarLinks({ feedUrl, linked, disabled, googleReady, calendarName }: { feedUrl: string | null; /** Whether Connect with Google is set up on this site. */ googleReady: boolean; /** The calendar Tany keeps in the owner's Google account. */ calendarName: string; linked: { connected: boolean; google: string | null; checkedAt: string | null; error: string | null }; disabled: boolean }) {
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

  const byAddress = (
    <>
      <Field>
        <FieldLabel htmlFor="cl-address">Secret calendar address</FieldLabel>
        <Input id="cl-address" value={address} disabled={disabled} autoComplete="off" spellCheck={false} placeholder="https://calendar.google.com/calendar/ical/..." onChange={(e) => setAddress(e.target.value)} />
        <FieldDescription>We keep only the times you are busy. Titles, places and guests are never saved.</FieldDescription>
      </Field>
      <Button className="w-fit" disabled={pending || disabled || !address.trim()} onClick={() => run(() => linkCalendar(address), "Calendar connected.", () => setAddress(""))}><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Connecting..." : "Connect calendar"}</Button>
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
  )

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HugeiconsIcon icon={CalendarSyncIcon} strokeWidth={2} className="size-5 text-primary" />
            Use my calendar
            {linked.connected ? <Badge variant={linked.error ? "destructive" : "live"}>{linked.error ? "Needs attention" : "Connected"}</Badge> : null}
          </CardTitle>
          <CardDescription>When you are busy in your own Google, Apple or Outlook calendar, customers cannot book that time.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          {linked.connected ? (
            <>
              {linked.google ? (
                <p className="flex items-center gap-2 font-medium">
                  <GoogleIcon className="size-5 shrink-0" />
                  <span className="min-w-0 truncate">{linked.google}</span>
                </p>
              ) : null}
              <p className={linked.error ? "text-destructive" : "text-muted-foreground"}>{linked.error ?? `Last checked ${linked.checkedAt ? when.format(new Date(linked.checkedAt)) : "just now"}. It is checked again whenever a customer picks a time.`}</p>
              <div className="flex flex-wrap gap-2">
                {linked.google && linked.error && !disabled ? <a href={CONNECT_GOOGLE} className={buttonVariants({ size: "sm" })}><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />Connect again</a> : null}
                <Button variant="outline" size="sm" disabled={pending} onClick={() => run(syncLinkedCalendar, "Calendar checked.")}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />{pending ? "Checking..." : "Check now"}</Button>
                <Button variant="ghost" size="sm" disabled={pending || disabled} onClick={() => setAsking("disconnect")}><HugeiconsIcon icon={Unlink03Icon} strokeWidth={2} data-icon="inline-start" />Disconnect</Button>
              </div>
            </>
          ) : (
            <>
              {googleReady ? (
                <>
                  <a href={CONNECT_GOOGLE} aria-disabled={disabled} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-fit", disabled && "pointer-events-none opacity-50")}>
                    <GoogleIcon className="size-5" />
                    Connect with Google
                  </a>
                  <p className="text-muted-foreground">Pick your Google account and press Allow. Tany sees only when you are busy, never what your events are.</p>
                  <details>
                    <summary className="cursor-pointer font-medium">I use Apple or Outlook</summary>
                    <div className="mt-4 grid gap-4">{byAddress}</div>
                  </details>
                </>
              ) : (
                byAddress
              )}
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
          {linked.google && !linked.error ? (
            <p>
              Done: new and changed bookings go to the calendar <span className="font-medium">{calendarName}</span> in your Google account, usually within a minute.
            </p>
          ) : feedUrl ? (
            <>
              <div className="flex flex-wrap gap-2">
                <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal!)}`} target="_blank" rel="noreferrer" className={buttonVariants()}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add to Google Calendar</a>
                <a href={webcal} className={buttonVariants({ variant: "outline" })}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add to iPhone or Mac</a>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(feedUrl)
                    toast.success("Link copied.")
                  }}
                ><HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
                  Copy link
                </Button>
              </div>
              <p className="text-muted-foreground">Keep this link private: anyone who has it can see your customers&apos; details. Google can take several hours to show a new booking, so use the Calendar page here for today&apos;s work.</p>
              <Button variant="ghost" size="sm" className="w-fit" disabled={pending || disabled} onClick={() => setAsking("replace")}><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />Replace link</Button>
            </>
          ) : (
            <Button className="w-fit" disabled={pending || disabled} onClick={() => run(makeCalendarLink, "Your calendar link is ready.")}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Creating..." : "Create my calendar link"}</Button>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "replace" ? "Replace the link?" : "Disconnect your calendar?"}</AlertDialogTitle>
            <AlertDialogDescription>{asking === "replace" ? "The old link stops working at once. Add the new one to your calendar app again." : linked.google ? `Customers can then book times when you are busy in your own calendar. The calendar "${calendarName}" is removed from your Google account. Your bookings stay in Tany.` : "Customers can then book times when you are busy in your own calendar."}</AlertDialogDescription>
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

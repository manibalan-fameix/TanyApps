import Link from "next/link"

import { BookingRulesForm } from "@/components/experts/booking-rules-form"
import { CalendarLinks } from "@/components/experts/calendar-links"
import { SettingsPage } from "@/components/settings/settings-page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { requireIndustry } from "@/lib/core/guards"
import { tenantUrl } from "@/lib/env"
import { googleCalendarConfig } from "@/lib/experts/google"
import { bookingRules, feedToken, linkedCalendar } from "@/lib/experts/store"
import { summariseHours } from "@/lib/hours"

export const metadata = { title: "Bookings and calendar" }
export const dynamic = "force-dynamic"

/** What Google, or our own checks, answered. Shown once, above the calendar cards. */
const GOOGLE_RESULT: Record<string, { ok?: true; text: string }> = {
  connected: { ok: true, text: "Google Calendar connected. Your bookings will show there in a minute." },
  denied: { text: "You did not allow access, so nothing was connected." },
  permissions: { text: "Tany needs both permissions. Connect again and leave both boxes ticked." },
  expired: { text: "That took too long. Please connect again." },
  limited: { text: "Too many tries. Please wait a few minutes." },
  owner: { text: "Only the owner can connect a calendar." },
  unavailable: { text: "Connecting with Google is not set up yet." },
  failed: { text: "Google could not connect your calendar. Please try again." },
}

export default async function CalendarSettingsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { dealer, owner } = await requireIndustry("experts")
  const [rules, token, linked] = await Promise.all([bookingRules(dealer.id), owner ? feedToken(dealer.id) : null, linkedCalendar(dealer.id)])
  const answer = (await searchParams).google
  const result = answer && Object.hasOwn(GOOGLE_RESULT, answer) ? GOOGLE_RESULT[answer] : null
  const hours = summariseHours(dealer.businessHours)
  const note = owner ? undefined : "Only the owner can change these."
  return (
    <div className="flex w-full flex-col gap-8">
      <SettingsPage title="Bookings and calendar" description="When customers can book you, and the calendar on your phone." note={note}>
        {hours ? (
          <p className="text-sm">Working hours: {hours}. <Link href="/settings/hours" className="underline">Change</Link></p>
        ) : (
          <Alert variant="destructive">
            <AlertTitle>Set your working hours</AlertTitle>
            <AlertDescription>Customers cannot book until you <Link href="/settings/hours" className="underline">add your hours</Link>.</AlertDescription>
          </Alert>
        )}
        <BookingRulesForm initial={rules} disabled={!owner} />
      </SettingsPage>
      {result ? (
        <Alert variant={result.ok ? "default" : "destructive"}>
          <AlertDescription>{result.text}</AlertDescription>
        </Alert>
      ) : null}
      <CalendarLinks
        googleReady={googleCalendarConfig() !== null || process.env.NODE_ENV === "development"}
        calendarName={`${dealer.displayName} bookings`}
        disabled={!owner}
        feedUrl={token ? tenantUrl(dealer.slug, `/api/t/calendar/${token}`) : null}
        linked={{ connected: linked.connected, google: owner ? linked.google : linked.google && "Google", checkedAt: linked.checkedAt?.toISOString() ?? null, error: linked.error }}
      />
    </div>
  )
}

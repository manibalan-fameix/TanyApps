import Link from "next/link"

import { BookingRulesForm } from "@/components/experts/booking-rules-form"
import { CalendarLinks } from "@/components/experts/calendar-links"
import { SettingsPage } from "@/components/settings/settings-page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { requireIndustry } from "@/lib/core/guards"
import { tenantUrl } from "@/lib/env"
import { bookingRules, feedToken, linkedCalendar } from "@/lib/experts/store"
import { summariseHours } from "@/lib/hours"

export const metadata = { title: "Bookings and calendar" }
export const dynamic = "force-dynamic"

export default async function CalendarSettingsPage() {
  const { dealer, owner } = await requireIndustry("experts")
  const [rules, token, linked] = await Promise.all([bookingRules(dealer.id), owner ? feedToken(dealer.id) : null, linkedCalendar(dealer.id)])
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
      <CalendarLinks
        disabled={!owner}
        feedUrl={token ? tenantUrl(dealer.slug, `/api/t/calendar/${token}`) : null}
        linked={{ connected: linked.connected, checkedAt: linked.checkedAt?.toISOString() ?? null, error: linked.error }}
      />
    </div>
  )
}

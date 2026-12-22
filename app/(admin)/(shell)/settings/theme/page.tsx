import { redirect } from "next/navigation"

import { SettingsPage } from "@/components/settings/settings-page"
import { ThemeForm } from "@/components/settings/theme-form"
import { getDealerContext } from "@/lib/auth/context"
import { getVertical } from "@/lib/verticals"

export const metadata = { title: "Theme" }

export default async function ThemePage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const { industry } = ctx.dealer
  const locked = ctx.role !== "owner" || !ctx.dealerInDb
  return (
    <SettingsPage
      title="Theme"
      description={`Colours and corner style for your ${getVertical(industry).pageNoun}.`}
      note={locked ? (ctx.dealerInDb ? "Only the owner can change these." : "Not available in the local demo account.") : undefined}
    >
      <ThemeForm cta={industry === "motors" ? "Book a test drive" : industry === "restaurants" || industry === "retail" ? "Order now" : "Book now"} initial={ctx.dealer.theme} disabled={locked} />
    </SettingsPage>
  )
}

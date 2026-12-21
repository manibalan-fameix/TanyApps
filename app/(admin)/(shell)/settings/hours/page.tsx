import { redirect } from "next/navigation"

import { HoursForm } from "@/components/settings/hours-form"
import { SettingsPage } from "@/components/settings/settings-page"
import { getDealerContext } from "@/lib/auth/context"
import { MANAGER_ONLY, canManageShop } from "@/lib/core/permissions"
import { getVertical, takesVisits } from "@/lib/verticals"

export const metadata = { title: "Business hours" }

export default async function HoursPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const locked = !canManageShop(ctx.role) || !ctx.dealerInDb
  return (
    <SettingsPage
      title="Business hours"
      description={takesVisits(ctx.dealer.industry) ? "Customers can only book visits that start and finish inside these hours." : ctx.dealer.industry === "motors" ? "Buyers use these hours to book test drives." : `Customers see these hours on your ${getVertical(ctx.dealer.industry).pageNoun}.`}
      note={locked ? (ctx.dealerInDb ? MANAGER_ONLY : "Not available in the local demo account.") : undefined}
    >
      <HoursForm initial={ctx.dealer.businessHours} disabled={locked} />
    </SettingsPage>
  )
}

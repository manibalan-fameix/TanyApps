import { redirect } from "next/navigation"

import { PageHeader } from "@/components/restaurant/page-header"
import { SettingsHome } from "@/components/settings/settings-home"
import { settingsSections } from "@/components/settings/sections"
import { getDealerContext } from "@/lib/auth/context"

export const metadata = { title: "Settings" }

export default async function SettingsPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Settings" />
      <SettingsHome sections={settingsSections(ctx.dealer.industry, ctx.dealer.businessType)} />
    </div>
  )
}

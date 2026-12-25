import { SettingsFrame } from "@/components/settings/settings-frame"
import { settingsSections } from "@/components/settings/sections"
import { getDealerContext } from "@/lib/auth/context"

/** One settings page sits beside the list of the other pages in its group. The Settings home itself is left as it is. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return children
  return <SettingsFrame sections={settingsSections(ctx.dealer.industry, ctx.dealer.businessType)}>{children}</SettingsFrame>
}

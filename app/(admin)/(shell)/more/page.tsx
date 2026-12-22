import { redirect } from "next/navigation"

import { MoreScreen } from "@/components/app/more-screen"
import { getDealerContext } from "@/lib/auth/context"
import { copy } from "@/lib/copy"
import { siteUrl } from "@/lib/tenant/domains"
import { worksOnline } from "@/lib/verticals"

export const metadata = { title: copy.admin.nav.more }
export const dynamic = "force-dynamic"

/** The "More" tab of the phone app. On a wide screen the left menu has all of this. */
export default async function MorePage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const { dealer } = ctx
  const active = { id: dealer.id, name: dealer.displayName, industry: dealer.industry, logoUrl: dealer.logoUrl }
  return (
    <MoreScreen
      active={active}
      businesses={ctx.businesses ?? [active]}
      planLabel={ctx.plan.label}
      publicUrl={await siteUrl(dealer.slug)}
      signedInAs={ctx.user.name || ctx.user.email || ""}
      online={worksOnline(dealer.industry, dealer.businessType)}
    />
  )
}

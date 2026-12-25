import { ScreenTitle } from "@/components/app/screen-title"
import { TozyPage } from "@/components/assistant/business-assistant"
import { getDealerContext } from "@/lib/auth/context"
import { requireRestaurant } from "@/lib/restaurant/guard"

export const metadata = { title: "Tozy" }
export const dynamic = "force-dynamic"

/** Tozy (TanyTozy), the AI buddy, as a full page beside the menu. Below Pro the page explains the plan. */
export default async function Page() {
  const s = await requireRestaurant()
  const ctx = await getDealerContext()
  const enabled = ctx.status === "ok" && ctx.dealerInDb && ctx.plan.assistant
  return (
    <>
      <ScreenTitle title="Tozy" />
      <TozyPage enabled={enabled} shopName={s.dealer.displayName} />
    </>
  )
}

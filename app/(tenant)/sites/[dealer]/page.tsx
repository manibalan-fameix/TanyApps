import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { pilotEnabled } from "@/lib/seo/policy"
import { notFound, redirect } from "next/navigation"

import { ChatWidget } from "@/components/chat/chat-widget"
import { ShowroomHome } from "@/components/motos/store/home"
import { ViewBeacon } from "@/components/tenant/view-beacon"
import { isChatEnabled } from "@/lib/ai/chat"
import { copy } from "@/lib/copy"
import { CabsHome } from "@/components/cabs/tenant/home"
import { StoreHome } from "@/components/restaurant/store/home"
import { loadStorefront } from "@/lib/restaurant/storefront-data"
import { loadShowroomListing } from "@/lib/cars/storefront"
import { BRANCHES_PATH, canHaveBranches } from "@/lib/dealers/branches"
import { shouldChooseBranch } from "@/lib/tenant/branch-choice"
import { brandPage } from "@/lib/tenant/branches"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { isOrderIndustry } from "@/lib/verticals"

const t = copy.tenant

/** The query keys the All cars page filters by (lib/cars/filters.ts). Old home links that carry them now open that page. */
const FILTER_KEYS = ["q", "model", "fuel", "transmission", "minPrice", "maxPrice", "minKm", "maxKm", "minYear", "maxYear", "bodyType", "colour", "rto", "owner", "seats", "feature", "safety", "warranty", "returnAssurance", "discount"]

export default async function DealerHome({
  params,
  searchParams,
}: {
  params: Promise<{ dealer: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer || dealer.suspended && dealer.seoEnrolled) notFound()
  if (canHaveBranches(dealer.industry) && !pilotEnabled(dealer) && (await brandPage(dealer.id))?.asksFirst && (await shouldChooseBranch(await searchParams))) redirect(BRANCHES_PATH)
  if (isOrderIndustry(dealer.industry)) return <>{pilotEnabled(dealer) && <Link href="/menu" className={buttonVariants({variant:"link"})}>Browse all products</Link>}<StoreHome dealer={dealer} store={await loadStorefront(dealer)} /></>
  if (dealer.industry === "cabs") return <CabsHome dealer={dealer} search={await searchParams} />

  const search = await searchParams
  if (FILTER_KEYS.some((key) => search[key] !== undefined)) {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(search)) for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, v)
    redirect(`/cars?${query.toString()}`)
  }

  // Showroom: the retail-style home (banners, shortcuts, rows of cars); the full filterable list is the All cars page (/cars).
  return (
    <>
      <ShowroomHome listing={await loadShowroomListing(dealer.id)} />
      {isChatEnabled() ? (
        <ChatWidget
          scope={{ type: "general" }}
          greeting={t.chat.generalGreeting(dealer.displayName)}
          questions={t.chat.generalQuestions}
          handoff={dealer.phone ? { phone: dealer.phone, message: t.chat.whatsappGeneral(dealer.displayName) } : null}
        />
      ) : null}
      <ViewBeacon />
    </>
  )
}

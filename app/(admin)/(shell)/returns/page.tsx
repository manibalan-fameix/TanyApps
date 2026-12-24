import Link from "next/link"

import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { ReturnsInbox } from "@/components/returns/inbox"
import { buttonVariants } from "@/components/ui/button"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { readReturnSettings, returnsConfigured } from "@/lib/returns/rules"
import { inbox } from "@/lib/returns/shop"
import { Settings02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "Returns" }
export const dynamic = "force-dynamic"

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { dealer, owner } = await requireRestaurant()
  const { id } = await searchParams
  const settings = readReturnSettings(dealer.profile)

  if (!returnsConfigured(dealer.profile))
    return (
      <div className="grid gap-6">
        <PageHeader title="Returns" description="Problems customers report on their orders, as a chat with you." />
        <EmptyState title="Returns are switched off" body="Switch them on to let signed-in customers report a damaged, wrong or missing item from their order.">
          <Link href="/settings/returns" className={buttonVariants()}><HugeiconsIcon icon={Settings02Icon} strokeWidth={2} data-icon="inline-start" />Set up returns</Link>
        </EmptyState>
      </div>
    )

  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader title="Returns" description="Problems customers report on their orders, longest waiting first." detail={settings.enabled ? undefined : "New return requests are switched off. Open conversations can still be finished."}>
        <Link href="/settings/returns" className={buttonVariants({ variant: "outline" })}><HugeiconsIcon icon={Settings02Icon} strokeWidth={2} data-icon="inline-start" />Return settings</Link>
      </PageHeader>
      <ReturnsInbox initialRows={await inbox(dealer.id)} initialId={id ?? null} owner={owner} dealerId={dealer.id} quickReplies={settings.quickReplies} />
    </div>
  )
}

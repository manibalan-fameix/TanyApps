import Link from "next/link"
import { redirect } from "next/navigation"

import { PageHeader } from "@/components/restaurant/page-header"
import { AddBranchButton, BranchTable, BrandPageCard } from "@/components/settings/branches"
import { buttonVariants } from "@/components/ui/button"
import { getDealerContext } from "@/lib/auth/context"
import { canHaveBranches } from "@/lib/dealers/branches"
import { publicRootDomain } from "@/lib/env"
import { listBranches } from "@/lib/tenant/branches"
import { siteUrl } from "@/lib/tenant/domains"
import { storeTerms } from "@/lib/verticals"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "Branches" }
export const dynamic = "force-dynamic"

export default async function BranchesPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const { dealer } = ctx
  if (!canHaveBranches(dealer.industry)) redirect("/dashboard")

  const owner = ctx.role === "owner" && ctx.dealerInDb && !ctx.devBypass
  const branches = owner ? await listBranches(ctx.user.id, dealer) : []
  const note = !ctx.dealerInDb || ctx.devBypass
    ? "Not available in the local demo account."
    : !owner
      ? "Only the owner can see and add branches."
      : branches === null
        ? "Branches need a database update (migration 0061) before they can be used."
        : null
  const main = branches?.find((b) => b.isMain && b.linked)
  const terms = storeTerms(dealer.industry, dealer.businessType)
  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="Branches" description="Run all your branches from one account. Each has its own page, orders, stock, staff and plan.">
        {!note && branches && branches.length > 1 ? <Link href="/analytics/branches" className={buttonVariants({ variant: "outline" })}>See sales<HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Link> : null}
        {!note && branches ? (
          <AddBranchButton
            branches={branches.map(({ id, name, items, linked }) => ({ id, name, items, linked }))}
            current={{ id: dealer.id, name: dealer.displayName, slug: branches.find((b) => b.isMain)?.slug ?? dealer.slug, city: dealer.city, phone: (dealer.phone ?? "").replace(/\D/g, "").slice(-10), colour: dealer.theme.primary }}
            industry={dealer.industry}
            itemsWord={terms.items}
            rootDomain={publicRootDomain()}
          />
        ) : null}
      </PageHeader>
      {note || !branches ? <p className="text-sm text-muted-foreground">{note}</p> : (
        <>
          <BranchTable brandPage branches={branches} currentId={dealer.id} />
          {main && branches.length > 1 ? (
            <BrandPageCard shown={branches.filter((b) => b.brandPage === "shown").length} asksFirst={main.asksFirst} mainName={main.name} mainUrl={await siteUrl(main.slug)} pageUrl={await siteUrl(main.slug, "/branches")} />
          ) : null}
        </>
      )}
    </div>
  )
}

import { notFound, redirect } from "next/navigation"

import { I18nProvider } from "@/components/i18n/i18n-provider"
import { LanguageSwitcher } from "@/components/i18n/language-switcher"
import { BranchChooser } from "@/components/restaurant/store/branch-chooser"
import { STORE_CONTENT } from "@/components/restaurant/store/layout"
import { PoweredBy } from "@/components/tenant/powered-by"
import { readStoreLanguages } from "@/lib/i18n/config"
import { loadMessages } from "@/lib/i18n/messages"
import { getStoreT, storeLocale } from "@/lib/i18n/server"
import { brandPage } from "@/lib/tenant/branches"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { siteUrl } from "@/lib/tenant/domains"
import { cn } from "@/lib/utils"

export async function generateMetadata() {
  return { title: (await getStoreT())("Our branches") }
}

/** Every branch of the brand, on every branch's address. The layout draws it without the shop around it: no branch is chosen yet. */
export default async function BranchesPage({ params }: { params: Promise<{ dealer: string }> }) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer) notFound()
  const brand = await brandPage(dealer.id)
  if (!brand) redirect("/")
  const locale = await storeLocale()
  const t = await getStoreT()
  const branches = await Promise.all(
    brand.branches.map(async ({ slug, isMain, ...b }) => ({ ...b, slug, href: await siteUrl(slug, isMain ? "/branches/open" : "/") })),
  )
  return (
    <I18nProvider locale={locale} messages={await loadMessages(locale)}>
      <main className={cn(STORE_CONTENT, "py-8 sm:py-12")}>
        <div className="mx-auto w-full max-w-2xl">
          <header className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {dealer.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={dealer.logoUrl} alt="" className="size-12 shrink-0 rounded-full bg-muted object-contain" />
              ) : null}
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight wrap-anywhere text-primary sm:text-3xl">{brand.name}</h1>
                <p className="text-sm text-muted-foreground">{t("Choose a branch to order from.")}</p>
              </div>
            </div>
            <LanguageSwitcher compact offered={readStoreLanguages(dealer.profile).offered} />
          </header>
          <BranchChooser branches={branches} />
        </div>
      </main>
      {dealer.whiteLabel ? null : <PoweredBy product={dealer.industry} />}
    </I18nProvider>
  )
}

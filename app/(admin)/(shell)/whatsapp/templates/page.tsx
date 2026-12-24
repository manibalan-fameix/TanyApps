import { desc } from "drizzle-orm"
import Link from "next/link"
import { redirect } from "next/navigation"

import { PageHeader } from "@/components/admin/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { MetaLibrary } from "@/components/whatsapp/meta-library"
import { type LibraryTemplate, TemplateLibrary } from "@/components/whatsapp/template-library"
import { WhatsAppTabs } from "@/components/whatsapp/whatsapp-tabs"
import { whatsappMessageTemplates } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { findProduct } from "@/lib/tany-whatsapp/products"
import { shareUrl } from "@/lib/env"
import { getVertical } from "@/lib/verticals"
import { audienceSize } from "@/lib/whatsapp/custom-templates"
import { DEFAULT_LIBRARY_LANGUAGE, isLibraryLanguage } from "@/lib/whatsapp/meta-library"
import { SNAPSHOT_DATE, loadLibrary } from "@/lib/whatsapp/meta-library-server"
import { whatsappPageState } from "@/lib/whatsapp/page-state"
import { starterProduct, vendorStarters } from "@/lib/whatsapp/template-model"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"
import { Add01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "WhatsApp templates" }
export const dynamic = "force-dynamic"

const DESCRIPTION =
  "Create and manage WhatsApp-approved messages. Start from a ready-made template, customise it and submit it to Meta. Once approved, send it to the customers who agreed. Meta charges your WhatsApp account per message."

const STATUSES = ["draft", "pending", "approved", "rejected"] as const

export default async function WhatsAppTemplatesPage({ searchParams }: { searchParams: Promise<{ view?: string; lang?: string }> }) {
  const { dealer, owner } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const state = await whatsappPageState(dealer)
  if (!state.available) redirect("/whatsapp")
  const { view, lang } = await searchParams
  const language = lang && isLibraryLanguage(lang) ? lang : DEFAULT_LIBRARY_LANGUAGE

  const db = scopedDb(dealer.id)
  const [rows, utility, marketing, library] = await Promise.all([
    db.whatsappMessageTemplates.select(undefined, { orderBy: [desc(whatsappMessageTemplates.updatedAt)] }),
    audienceSize(db, "utility"),
    audienceSize(db, "marketing"),
    loadLibrary(dealer.id, language),
  ])
  const templates: LibraryTemplate[] = rows.map((t) => ({
    id: t.id,
    name: t.name,
    category: t.category === "marketing" ? "marketing" : "utility",
    language: t.language,
    content: t.content,
    status: (STATUSES as readonly string[]).includes(t.status) ? (t.status as LibraryTemplate["status"]) : "pending",
    rejectionReason: t.rejectionReason,
    lastSentAt: t.lastSentAt?.toISOString() ?? null,
    lastSentCount: t.lastSentCount,
    updatedAt: t.updatedAt.toISOString(),
  }))
  const shop = { url: shareUrl(dealer.slug, "/"), phone: dealer.phone ?? "" }
  const added = rows.flatMap((t) => (t.starterKey?.startsWith("meta:") ? [`${t.starterKey.slice(5)}:${t.language}`] : []))
  const product = starterProduct(dealer.industry)
  const productName = (product && findProduct(product)?.name) || getVertical(dealer.industry).label

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="WhatsApp" description={DESCRIPTION}>
        {owner ? <Link href="/whatsapp/templates/new" className={buttonVariants()}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Create template</Link> : null}
      </PageHeader>
      <WhatsAppTabs active="/whatsapp/templates" />
      {!state.connected ? (
        <Alert>
          <AlertTitle>Connect WhatsApp to submit templates to Meta</AlertTitle>
          <AlertDescription>You can write drafts now. Meta reviews each template once your number is connected, usually within minutes and at most a day.</AlertDescription>
        </Alert>
      ) : null}
      <TemplateLibrary
        templates={templates}
        starters={vendorStarters(dealer.industry)}
        productName={productName}
        view={view === "starters" || view === "meta" ? view : "mine"}
        connected={state.connected}
        canSend={state.connected && state.inPlan && state.sendingOn && state.account?.status === "connected"}
        audience={{ utility, marketing }}
        disabled={!owner}
        metaLibrary={{
          count: library.items.length,
          content: (
            <MetaLibrary items={library.items} language={language} live={library.live} savedOn={SNAPSHOT_DATE} connected={state.connected} disabled={!owner} shop={shop} added={added} />
          ),
        }}
      />
    </div>
  )
}

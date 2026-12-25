import { eq } from "drizzle-orm"
import { notFound, redirect } from "next/navigation"

import { type EditorTemplate, TemplateEditor } from "@/components/whatsapp/template-editor"
import { whatsappMessageTemplates } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { shareUrl } from "@/lib/env"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { draftFromLibrary, customiseBlocker, isLibraryLanguage } from "@/lib/whatsapp/meta-library"
import { findLibraryTemplate } from "@/lib/whatsapp/meta-library-server"
import { whatsappPageState } from "@/lib/whatsapp/page-state"
import { draftFromStarter, emptyContent, vendorStarters } from "@/lib/whatsapp/template-model"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"

export const metadata = { title: "WhatsApp template" }
export const dynamic = "force-dynamic"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STATUSES = ["draft", "pending", "approved", "rejected"] as const

/** One template: `new` (optionally from a starter, `?starter=key`) or a saved one by id. */
export default async function WhatsAppTemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ starter?: string; library?: string; lang?: string }> }) {
  const { dealer, owner } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const state = await whatsappPageState(dealer)
  if (!state.available) redirect("/whatsapp")
  const [{ id }, { starter: starterKey, library, lang }] = await Promise.all([params, searchParams])
  const shopUrl = shareUrl(dealer.slug, "/")

  let template: EditorTemplate
  if (id === "new") {
    if (!owner) redirect("/whatsapp/templates")
    const starter = starterKey ? vendorStarters(dealer.industry).find((s) => s.key === starterKey) : undefined
    // "Customise" on a Facebook (Meta library) template: its words as a draft, which goes to Meta for review.
    const fromLibrary = !starter && library && lang && isLibraryLanguage(lang) ? await findLibraryTemplate(dealer.id, library, lang) : null
    const libraryDraft = fromLibrary && !customiseBlocker(fromLibrary) ? draftFromLibrary(fromLibrary, { url: shopUrl, phone: dealer.phone ?? "" }) : null
    const draft = starter
      ? draftFromStarter(starter, { url: shopUrl, phone: dealer.phone, name: dealer.displayName })
      : (libraryDraft ?? { name: "", category: "utility" as const, language: "en", content: emptyContent() })
    const sourceKey = starter?.key ?? (libraryDraft && fromLibrary ? `meta-edit:${fromLibrary.name}` : null)
    template = { id: null, name: draft.name, category: draft.category === "marketing" ? "marketing" : "utility", language: draft.language, content: draft.content, starterKey: sourceKey, status: "draft", rejectionReason: null, atMeta: false }
  } else {
    if (!UUID.test(id)) notFound()
    const [row] = await scopedDb(dealer.id).whatsappMessageTemplates.select(eq(whatsappMessageTemplates.id, id), { limit: 1 })
    if (!row) notFound()
    template = {
      id: row.id,
      name: row.name,
      category: row.category === "marketing" ? "marketing" : "utility",
      language: row.language,
      content: row.content,
      starterKey: row.starterKey,
      status: (STATUSES as readonly string[]).includes(row.status) ? (row.status as EditorTemplate["status"]) : "pending",
      rejectionReason: row.rejectionReason,
      atMeta: row.status !== "draft" || row.metaTemplateId !== null,
    }
  }

  return <TemplateEditor key={template.id ?? `new-${template.starterKey ?? ""}`} template={template} connected={state.connected} disabled={!owner} shopUrl={shopUrl} />
}

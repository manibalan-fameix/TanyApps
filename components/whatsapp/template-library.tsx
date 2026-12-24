"use client"

// A business's Templates screen, laid out like the admin side's: "Your templates" (the team's list, with Category and Status
// filters) and the starter library (the super admin's starter cards, grouped Start here / Utility / Marketing as in the team's
// service), plus "Facebook templates", Meta's own library. Opening a template goes to its own editor page.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { refreshCustomTemplatesAction, sendTemplateAction, submitTemplateAction, deleteTemplateAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { EmptyState } from "@/components/admin/page-header"
import { ToggleChip } from "@/components/app/toggle-chip"
import { type ColDef, type CustomCellRendererProps, DataGrid, optionsFilter } from "@/components/data-table/data-grid"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/lib/toast"
import { type CustomTemplateStatus, type StarterTemplate, type TemplateCategory, type WhatsAppTemplateContent, fillBody, languageLabel, templateVariables } from "@/lib/whatsapp/template-model"
import { CATEGORY_LABEL, CategoryBadge, STATUS_LABEL, TemplatePreview, TemplateStatusBadge } from "./template-parts"
import { Add01Icon, CheckListIcon, PlayIcon, RefreshIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type LibraryTemplate = {
  id: string
  name: string
  category: TemplateCategory
  language: string
  content: WhatsAppTemplateContent
  status: CustomTemplateStatus
  rejectionReason: string | null
  lastSentAt: string | null
  lastSentCount: number | null
  updatedAt: string
}

type Row = LibraryTemplate & { preview: string; languageName: string; updated: string; sent: string }

const ROOT = "/whatsapp/templates"
const editable = (status: CustomTemplateStatus) => status === "draft" || status === "rejected"
const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso))

type Ctx = {
  open: (row: Row) => void
  send: (row: Row) => void
  submit: (row: Row) => void
  remove: (row: Row) => void
  canSend: boolean
  connected: boolean
  disabled: boolean
}

export function TemplateLibrary({
  templates,
  starters,
  productName,
  view,
  connected,
  canSend,
  audience,
  disabled,
  metaLibrary,
}: {
  templates: LibraryTemplate[]
  starters: StarterTemplate[]
  productName: string
  view: "mine" | "starters" | "meta"
  /** The "Facebook templates" tab: Meta's own library (components/whatsapp/meta-library.tsx). */
  metaLibrary: { count: number; content: React.ReactNode }
  connected: boolean
  canSend: boolean
  audience: { utility: number; marketing: number }
  disabled: boolean
}) {
  const router = useRouter()
  const [tab, setTab] = useState<string>(view)
  const [shownView, setShownView] = useState(view)
  // The address picked another tab (for example after adding a Facebook template): follow it.
  if (view !== shownView) {
    setShownView(view)
    setTab(view)
  }
  const [sending, setSending] = useState<LibraryTemplate | null>(null)
  const [pending, start] = useTransition()

  const run = (work: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const result = await work()
      if (result.ok) toast.success(done)
      else toast.error(result.error ?? "Something went wrong.")
      router.refresh()
    })

  const rows = useMemo<Row[]>(
    () =>
      templates.map((t) => ({
        ...t,
        preview: fillBody(t.content.body, t.content.examples).replace(/\s+/g, " "),
        languageName: languageLabel(t.language),
        updated: day(t.updatedAt),
        sent: t.lastSentAt ? `${day(t.lastSentAt)} · ${t.lastSentCount ?? 0}` : "Never",
      })),
    [templates],
  )

  const context: Ctx = {
    open: (row) => router.push(`${ROOT}/${row.id}`),
    send: (row) => setSending(row),
    submit: (row) => run(() => submitTemplateAction(row.id), "Submitted to Meta for approval."),
    remove: (row) => run(() => deleteTemplateAction(row.id), "Template deleted."),
    canSend,
    connected,
    disabled: disabled || pending,
  }

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      {
        field: "name",
        headerName: "Template",
        minWidth: 260,
        flex: 2,
        phone: "title",
        valueGetter: ({ data }) => (data ? `${data.name} ${data.preview}` : ""),
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) =>
          data ? (
            <div className="grid min-w-0 gap-0.5 py-1">
              <span className="truncate font-mono text-caption font-medium">{data.name}</span>
              <span className="truncate text-xs text-muted-foreground">{data.preview}</span>
              {data.status === "rejected" && data.rejectionReason ? <span className="truncate text-xs text-destructive">Meta: {data.rejectionReason}</span> : null}
            </div>
          ) : null,
      },
      {
        field: "category",
        headerName: "Category",
        width: 130,
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) => (data ? <CategoryBadge category={data.category} /> : null),
        ...(optionsFilter({ options: ["utility", "marketing"], labels: CATEGORY_LABEL }) as Partial<ColDef<Row>>),
      },
      { field: "languageName", headerName: "Language", width: 120, phone: "hidden" },
      {
        field: "status",
        headerName: "Status",
        width: 130,
        phone: "end",
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) => (data ? <TemplateStatusBadge status={data.status} /> : null),
        ...(optionsFilter({ options: ["draft", "pending", "approved", "rejected"], labels: STATUS_LABEL }) as Partial<ColDef<Row>>),
      },
      { field: "sent", headerName: "Last sent", width: 140, phone: "hidden" },
      { field: "updated", headerName: "Updated", width: 110, phone: "hidden", valueGetter: ({ data }) => data?.updatedAt ?? "", valueFormatter: ({ data }) => data?.updated ?? "" },
      {
        colId: "actions",
        headerName: "",
        width: 70,
        sortable: false,
        filter: false,
        pinned: "right",
        cellRenderer: ({ data, context: ctx }: CustomCellRendererProps<Row, unknown, Ctx>) =>
          data ? (
            <DataTableRowActions
              label={`Actions for ${data.name}`}
              actions={[
                editable(data.status) && !ctx.disabled ? { label: "Edit", onClick: () => ctx.open(data) } : { label: "View", onClick: () => ctx.open(data) },
                data.status === "approved" && { label: "Send to customers", disabled: ctx.disabled || !ctx.canSend, onClick: () => ctx.send(data) },
                editable(data.status) && ctx.connected && { label: "Submit for approval", disabled: ctx.disabled, onClick: () => ctx.submit(data) },
                {
                  label: "Delete",
                  destructive: true,
                  disabled: ctx.disabled,
                  confirm: { title: `Delete ${data.name}?`, description: data.status === "draft" ? "The draft is removed." : "It is also removed from your WhatsApp account, and messages still waiting to go are not sent." },
                  onClick: () => ctx.remove(data),
                },
              ]}
            />
          ) : null,
      } as ColDef<Row>,
    ],
    [],
  )

  const inReview = templates.some((t) => t.status === "pending")

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-4">
      <TabsList>
        <TabsTrigger value="mine">Your templates ({templates.length})</TabsTrigger>
        <TabsTrigger value="starters">{productName} starters ({starters.length})</TabsTrigger>
        <TabsTrigger value="meta">Facebook templates ({metaLibrary.count})</TabsTrigger>
      </TabsList>

      <TabsContent value="mine" className="flex flex-col gap-4">
        {templates.length ? (
          <Card>
            <CardHeader>
              <CardTitle>Your templates</CardTitle>
              <CardDescription>Meta approves each one before it can be sent. Marketing goes only to customers who asked for offers.</CardDescription>
              {connected && inReview ? (
                <CardAction>
                  <Button size="sm" variant="outline" disabled={disabled || pending} onClick={() => run(refreshCustomTemplatesAction, "Checked with Meta.")}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />Check status</Button>
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
              <DataGrid<Row> rows={rows} columns={columns} searchPlaceholder="Search templates..." noMatches="No templates match your filters." context={context} />
            </CardContent>
          </Card>
        ) : (
          <EmptyState title="No templates yet" body="Start from a ready-made template for your business, customise it, then submit it to Meta for approval.">
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => setTab("starters")}><HugeiconsIcon icon={CheckListIcon} strokeWidth={2} data-icon="inline-start" />Browse starter templates</Button>
              <Link href={`${ROOT}/new`} className={buttonVariants({ size: "sm", variant: "ghost" })}><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />Start from scratch</Link>
            </div>
          </EmptyState>
        )}
      </TabsContent>

      <TabsContent value="starters">
        <StarterLibrary starters={starters} productName={productName} disabled={disabled} />
      </TabsContent>

      <TabsContent value="meta">{metaLibrary.content}</TabsContent>

      <SendSheet template={sending} audience={audience} onClose={() => setSending(null)} />
    </Tabs>
  )
}

/** A starter, drawn like the super admin's starter card, with the team's "Use template". */
function StarterCard({ starter, disabled }: { starter: StarterTemplate; disabled: boolean }) {
  const variables = templateVariables(starter.body)
  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle>{starter.title}</CardTitle>
          <CategoryBadge category={starter.category} />
        </div>
        <CardDescription>{starter.purpose}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <TemplatePreview body={starter.body} buttons={starter.buttons} examples={starter.examples} compact />
        <dl className="grid gap-1 text-xs">
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-muted-foreground">Variables</dt>
            <dd className="min-w-0">{variables.length ? variables.map((n) => `{{${n}}} ${starter.examples[n - 1]}`).join(" · ") : "None"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-muted-foreground">Buttons</dt>
            <dd className="min-w-0">{starter.buttons.length ? starter.buttons.map((b) => b.text).join(" · ") : "None"}</dd>
          </div>
        </dl>
      </CardContent>
      <CardFooter className="justify-between gap-2">
        <code className="truncate text-xs text-muted-foreground">{starter.key}</code>
        {disabled ? null : (
          <Link href={`${ROOT}/new?starter=${encodeURIComponent(starter.key)}`} className={buttonVariants({ size: "sm" })} aria-label={`Use the ${starter.title} template`}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
            Use template
          </Link>
        )}
      </CardFooter>
    </Card>
  )
}

function StarterLibrary({ starters, productName, disabled }: { starters: StarterTemplate[]; productName: string; disabled: boolean }) {
  if (!starters.length)
    return (
      <EmptyState title={`Starter templates for ${productName} are coming soon`} body="You can still create a template from scratch.">
        <Link href={`${ROOT}/new`} className={buttonVariants({ size: "sm" })}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Create template</Link>
      </EmptyState>
    )
  const groups = [
    { id: "featured", title: "Start here", description: "Welcome a customer and offer what they can do", items: starters.filter((s) => s.featured) },
    ...(["utility", "marketing"] as const).map((category) => ({
      id: category,
      title: CATEGORY_LABEL[category],
      description: category === "utility" ? "Order, payment and appointment updates" : "Offers, follow-ups and feedback",
      items: starters.filter((s) => s.category === category && !s.featured),
    })),
  ].filter((g) => g.items.length)
  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-muted-foreground">
        Starter templates are ready-made drafts for {productName}. Using one creates a draft for your business that you can edit and then submit to Meta. Templates can only be sent after Meta approves them.
      </p>
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`starters-${group.id}`} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 id={`starters-${group.id}`} className="type-section">{group.title}</h2>
            <span className="text-sm text-muted-foreground">{group.description} · {group.items.length}</span>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {group.items.map((s) => (
              <li key={s.key}>
                <StarterCard starter={s} disabled={disabled} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

type Value = { source: "name" } | { source: "text"; text: string }

/** Sending an approved template: fill in the values, see who gets it, confirm. */
function SendSheet({ template, audience, onClose }: { template: LibraryTemplate | null; audience: { utility: number; marketing: number }; onClose: () => void }) {
  const router = useRouter()
  const variables = template ? templateVariables(template.content.body) : []
  const [values, setValues] = useState<Value[]>([])
  const [asking, setAsking] = useState(false)
  const [pending, start] = useTransition()
  const current: Value[] = variables.map((_, i) => values[i] ?? (i === 0 && /^Hi \{\{1\}\}/.test(template?.content.body.trimStart() ?? "") ? { source: "name" } : { source: "text", text: template?.content.examples[i] ?? "" }))
  const reach = template ? (template.category === "marketing" ? audience.marketing : audience.utility) : 0
  const examples = template ? current.map((v, i) => (v.source === "name" ? template.content.examples[i] || "Priya" : v.text)) : []

  const send = () =>
    start(async () => {
      if (!template) return
      const result = await sendTemplateAction(template.id, current)
      setAsking(false)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(`Sending to ${result.queued} customers. It takes a few minutes for everyone to get it.`)
      setValues([])
      onClose()
      router.refresh()
    })

  return (
    <Sheet open={template !== null} onOpenChange={(o) => { if (!o) { setValues([]); onClose() } }}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Send {template?.name}</SheetTitle>
          <SheetDescription>
            {template?.category === "marketing" ? `Goes to the ${reach} customers who asked for offers.` : `Goes to the ${reach} customers who agreed to WhatsApp messages from you.`} Meta charges you for each message.
          </SheetDescription>
        </SheetHeader>
        {template ? (
          <FieldGroup className="px-6 pb-6">
            {variables.map((n, i) => {
              const v = current[i]
              return (
                <Field key={n}>
                  <FieldLabel>{`Variable {{${n}}}`}</FieldLabel>
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip on={v.source === "name"} onClick={() => setValues(current.map((x, j) => (j === i ? { source: "name" } : x)))}>Customer&apos;s first name</ToggleChip>
                    <ToggleChip on={v.source === "text"} onClick={() => setValues(current.map((x, j) => (j === i ? { source: "text", text: template.content.examples[i] ?? "" } : x)))}>Same for everyone</ToggleChip>
                  </div>
                  {v.source === "text" ? (
                    <Input aria-label={`Words for {{${n}}}`} value={v.text} maxLength={60} onChange={(e) => setValues(current.map((x, j) => (j === i ? { source: "text", text: e.target.value } : x)))} />
                  ) : (
                    <FieldDescription>From their latest order. Customers without one see &quot;there&quot;.</FieldDescription>
                  )}
                </Field>
              )
            })}
            <TemplatePreview header={template.content.header} body={template.content.body} footer={template.content.footer} buttons={template.content.buttons} examples={examples} />
            <Button className="w-fit" disabled={pending || reach === 0} onClick={() => setAsking(true)}>{reach === 0 ? "No customers to send to yet" : `Send to ${reach} customers`}</Button>
          </FieldGroup>
        ) : null}
      </SheetContent>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send to {reach} customers?</AlertDialogTitle>
            <AlertDialogDescription>Each customer gets it once. Meta charges your WhatsApp account for every message.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={send}>{pending ? "Sending..." : "Send"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  )
}

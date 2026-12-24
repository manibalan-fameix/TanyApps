"use client"

// One template on its own page, laid out like the team's template editor: name, category and language, then Header, Body,
// Variable examples, Footer and Buttons, with the WhatsApp preview beside them. Save draft, Submit for approval and Check status
// work as they do there.
import { ArrowLeft01Icon, Cancel01Icon, Delete02Icon, PlusSignIcon, RefreshIcon, SentIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"

import { deleteTemplateAction, refreshCustomTemplatesAction, saveTemplateAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { PageHeader } from "@/components/admin/page-header"
import { ToggleChip } from "@/components/app/toggle-chip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"
import {
  type CustomTemplateStatus,
  TEMPLATE_LANGUAGES,
  TEMPLATE_LIMITS,
  type TemplateButton,
  type TemplateCategory,
  type WhatsAppTemplateContent,
  templateVariables,
  validateTemplate,
} from "@/lib/whatsapp/template-model"
import { CATEGORY_LABEL, TemplatePreview, TemplateStatusBadge } from "./template-parts"

export type EditorTemplate = {
  id: string | null
  name: string
  category: TemplateCategory
  language: string
  content: WhatsAppTemplateContent
  starterKey: string | null
  status: CustomTemplateStatus
  rejectionReason: string | null
  /** Meta has seen it, so its name and language can no longer change. */
  atMeta: boolean
}

const ROOT = "/whatsapp/templates"
const BUTTON_TYPES = [
  { value: "QUICK_REPLY", label: "Quick reply" },
  { value: "URL", label: "Visit website" },
  { value: "PHONE_NUMBER", label: "Call phone" },
]

function Counter({ value, max }: { value: number; max: number }) {
  return <span className={value > max ? "text-xs tabular-nums text-destructive" : "text-xs tabular-nums text-muted-foreground"}>{value}/{max}</span>
}

const nextVariable = (body: string) => (templateVariables(body).at(-1) ?? 0) + 1

export function TemplateEditor({ template, connected, disabled, shopUrl }: { template: EditorTemplate; connected: boolean; disabled: boolean; shopUrl: string }) {
  const router = useRouter()
  const [name, setName] = useState(template.name)
  const [category, setCategory] = useState<TemplateCategory>(template.category)
  const [language, setLanguage] = useState(template.language)
  const [content, setContent] = useState(template.content)
  const [busy, setBusy] = useState<"save" | "submit" | "refresh" | "delete" | null>(null)
  const [pending, start] = useTransition()
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const editable = !disabled && (template.status === "draft" || template.status === "rejected")
  const variables = templateVariables(content.body)
  const issues = validateTemplate({ name, category, language, content })
  const dirty = !template.id || JSON.stringify({ name, category, language, content }) !== JSON.stringify({ name: template.name, category: template.category, language: template.language, content: template.content })

  const update = (patch: Partial<WhatsAppTemplateContent>) =>
    setContent((current) => {
      const next = { ...current, ...patch }
      const count = templateVariables(next.body).length
      return { ...next, examples: Array.from({ length: count }, (_, i) => next.examples[i] ?? "") }
    })
  const setButton = (index: number, button: TemplateButton) => update({ buttons: content.buttons.map((b, i) => (i === index ? button : b)) })
  const addVariable = () => {
    const token = `{{${nextVariable(content.body)}}}`
    const element = bodyRef.current
    const at = element?.selectionStart ?? content.body.length
    update({ body: `${content.body.slice(0, at)}${token}${content.body.slice(element?.selectionEnd ?? at)}` })
    requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(at + token.length, at + token.length)
    })
  }

  const run = (kind: "save" | "submit" | "refresh" | "delete") =>
    start(async () => {
      setBusy(kind)
      try {
        if (kind === "delete") {
          const result = await deleteTemplateAction(template.id)
          if (!result.ok) return void toast.error(result.error)
          toast.success("Template deleted.")
          router.push(ROOT)
          return
        }
        if (kind === "refresh") {
          const result = await refreshCustomTemplatesAction()
          if (result.ok) toast.success("Checked with Meta.")
          else toast.error(result.error)
          router.refresh()
          return
        }
        const result = await saveTemplateAction({ id: template.id ?? undefined, name, category, language, starterKey: template.starterKey, content }, kind === "submit")
        if (!result.ok) {
          toast.error(result.error)
          router.refresh()
          return
        }
        toast.success(kind === "submit" ? "Submitted to Meta for approval. The answer shows here, usually within minutes." : "Draft saved.")
        if (!template.id) router.replace(`${ROOT}/${result.id}`)
        else router.refresh()
      } finally {
        setBusy(null)
      }
    })

  const description =
    template.status === "pending"
      ? "Meta is reviewing this template. It can be used once approved."
      : template.status === "approved"
        ? "Approved by Meta. Send it to customers from Templates."
        : "Write your message, then submit it to Meta for approval."

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <Link href={ROOT} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-4" />
        Templates
      </Link>
      <PageHeader title={template.id ? template.name || "Untitled template" : "New template"} detail={description}>
        <TemplateStatusBadge status={template.status} />
        {template.id && template.status === "draft" && !template.atMeta && !disabled ? (
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => run("delete")}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />{busy === "delete" ? "Deleting..." : "Delete"}</Button>
        ) : null}
        {template.status === "pending" && connected && !disabled ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run("refresh")}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />{busy === "refresh" ? "Checking..." : "Check status"}</Button>
        ) : null}
        {editable ? (
          <>
            <Button size="sm" variant="outline" disabled={pending || !dirty} onClick={() => run("save")}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{busy === "save" ? "Saving..." : "Save draft"}</Button>
            <Button size="sm" disabled={pending || !connected || issues.length > 0} onClick={() => run("submit")}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />{busy === "submit" ? "Submitting..." : "Submit for approval"}</Button>
          </>
        ) : null}
      </PageHeader>

      {template.status === "rejected" && template.rejectionReason ? (
        <Alert variant="destructive">
          <AlertTitle>Meta rejected this template</AlertTitle>
          <AlertDescription>{template.rejectionReason}. Edit it and submit it again.</AlertDescription>
        </Alert>
      ) : null}
      {editable && !connected ? (
        <Alert>
          <AlertTitle>Connect WhatsApp to submit templates to Meta</AlertTitle>
          <AlertDescription>Drafts can be saved now.</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardContent>
            <FieldGroup className="grid form-grid">
              <Field className="form-wide">
                <FieldLabel htmlFor="tpl-name">Template name</FieldLabel>
                <Input
                  id="tpl-name"
                  className="font-mono"
                  value={name}
                  disabled={!editable || template.atMeta}
                  maxLength={TEMPLATE_LIMITS.name}
                  placeholder="order_confirmed"
                  onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
                />
                <FieldDescription>Lowercase letters, numbers and underscores. Customers do not see it.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Category</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {(["utility", "marketing"] as const).map((c) => (
                    <ToggleChip key={c} on={category === c} disabled={!editable} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c]}</ToggleChip>
                  ))}
                </div>
                <FieldDescription>
                  {category === "utility"
                    ? "Utility: facts about a customer's order, booking or account. Wording that persuades, like a discount, is Marketing."
                    : "Marketing: offers and news. Only customers who asked for offers get them."}
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Language</FieldLabel>
                <Select items={TEMPLATE_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} value={language} disabled={!editable || template.atMeta} onValueChange={(v) => setLanguage(String(v))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>

              <Field className="form-wide">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="tpl-header">Header <span className="font-normal text-muted-foreground">Optional</span></FieldLabel>
                  <Counter value={content.header.length} max={TEMPLATE_LIMITS.header} />
                </div>
                <Input id="tpl-header" value={content.header} disabled={!editable} maxLength={TEMPLATE_LIMITS.header + 10} placeholder="e.g. Order update" onChange={(e) => update({ header: e.target.value })} />
              </Field>

              <Field className="form-wide">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="tpl-body">Body</FieldLabel>
                  <Counter value={content.body.length} max={TEMPLATE_LIMITS.body} />
                </div>
                <Textarea ref={bodyRef} id="tpl-body" rows={7} value={content.body} disabled={!editable} maxLength={TEMPLATE_LIMITS.body + 100} placeholder="Hi {{1}}, your order {{2}} has been confirmed." onChange={(e) => update({ body: e.target.value })} />
                <FieldDescription>Use {"{{1}}"}, {"{{2}}"} … for details that change per customer. Put a word between *stars* to make it bold.</FieldDescription>
                {editable ? (
                  <Button size="sm" variant="ghost" className="w-fit" onClick={addVariable}>
                    <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
                    Add variable
                  </Button>
                ) : null}
              </Field>

              <FieldSet className="form-wide">
                <FieldLegend variant="label">Variable examples</FieldLegend>
                <FieldDescription>Meta reviews your template with these sample values. They are not sent to customers.</FieldDescription>
                {variables.length ? (
                  <div className="grid gap-2">
                    {variables.map((n, index) => (
                      <label key={n} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{`{{${n}}}`}</span>
                        <Input
                          value={content.examples[index] ?? ""}
                          disabled={!editable}
                          maxLength={TEMPLATE_LIMITS.example}
                          placeholder={`Example for {{${n}}}`}
                          aria-label={`Example for variable ${n}`}
                          onChange={(e) => update({ examples: content.examples.map((value, i) => (i === index ? e.target.value : value)) })}
                        />
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No variables in this message.</p>
                )}
              </FieldSet>

              <Field className="form-wide">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="tpl-footer">Footer <span className="font-normal text-muted-foreground">Optional</span></FieldLabel>
                  <Counter value={content.footer.length} max={TEMPLATE_LIMITS.footer} />
                </div>
                <Input id="tpl-footer" value={content.footer} disabled={!editable} maxLength={TEMPLATE_LIMITS.footer + 10} placeholder={category === "marketing" ? "Reply STOP OFFERS to stop these" : "e.g. Thank you for shopping with us"} onChange={(e) => update({ footer: e.target.value })} />
              </Field>

              <FieldSet className="form-wide">
                <FieldLegend variant="label">Buttons <span className="font-normal text-muted-foreground">Optional</span></FieldLegend>
                <FieldDescription>Quick replies, a website link or a call button. A tap on a quick reply reaches your auto-reply.</FieldDescription>
                <div className="grid gap-2">
                  {content.buttons.map((button, index) => (
                    <div key={index} className="grid gap-2 rounded-lg bg-muted/50 p-2 sm:grid-cols-[9.5rem_minmax(0,10rem)_minmax(0,1fr)_auto] sm:items-center">
                      <Select
                        items={BUTTON_TYPES}
                        value={button.type}
                        disabled={!editable}
                        onValueChange={(v) =>
                          setButton(index, v === "URL" ? { type: "URL", text: button.text, url: shopUrl } : v === "PHONE_NUMBER" ? { type: "PHONE_NUMBER", text: button.text, phoneNumber: "" } : { type: "QUICK_REPLY", text: button.text })
                        }
                      >
                        <SelectTrigger className="w-full" aria-label="Button type"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {BUTTON_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Input aria-label="Button label" value={button.text} disabled={!editable} maxLength={TEMPLATE_LIMITS.buttonText} placeholder="Label" onChange={(e) => setButton(index, { ...button, text: e.target.value })} />
                      {button.type === "URL" ? (
                        <Input aria-label="Website link" value={button.url} disabled={!editable} placeholder="https://" onChange={(e) => setButton(index, { ...button, url: e.target.value.trim() })} />
                      ) : button.type === "PHONE_NUMBER" ? (
                        <Input aria-label="Phone number" value={button.phoneNumber} disabled={!editable} placeholder="+919876543210" onChange={(e) => setButton(index, { ...button, phoneNumber: e.target.value.trim() })} />
                      ) : (
                        <span className="hidden text-xs text-muted-foreground sm:block">Customer taps to reply</span>
                      )}
                      {editable ? (
                        <Button size="icon-sm" variant="ghost" aria-label={`Remove ${button.text || "button"}`} onClick={() => update({ buttons: content.buttons.filter((_, i) => i !== index) })}>
                          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  {editable && content.buttons.length < TEMPLATE_LIMITS.buttons ? (
                    <Button size="sm" variant="outline" className="w-fit" onClick={() => update({ buttons: [...content.buttons, { type: "QUICK_REPLY", text: "" }] })}>
                      <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
                      Add button
                    </Button>
                  ) : null}
                </div>
              </FieldSet>

              {editable && issues.length ? (
                <Alert className="form-wide">
                  <AlertTitle>Before submitting to Meta</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4">
                      {issues.map((issue) => <li key={`${issue.field}:${issue.message}`}>{issue.message}</li>)}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}
            </FieldGroup>
          </CardContent>
        </Card>

        <aside className="flex flex-col gap-2 lg:sticky lg:top-20">
          <p className="text-sm font-medium text-muted-foreground">Preview</p>
          <TemplatePreview header={content.header} body={content.body} footer={content.footer} buttons={content.buttons} examples={content.examples} className="min-h-40" />
          <p className="text-xs text-muted-foreground">Highlighted text shows your example values. Customers see the real details you send.</p>
        </aside>
      </div>
    </div>
  )
}

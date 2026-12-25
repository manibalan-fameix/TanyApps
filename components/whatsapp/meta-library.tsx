"use client"

// The "Facebook templates" tab: Meta's own template library, laid out like WhatsApp Manager's Template library: search and
// language on top, a filter column on the left (Category, Industry, then each topic with its use cases and counts) and the
// templates as WhatsApp messages on the right. On a phone the filters open from a "Filters" button. "Use" adds one to the
// business's account as it is (Meta approves it straight away); "Customise" opens it as a draft in Tany's editor, which then
// goes to Meta for review like any other.
import { Add01Icon, ArrowDown01Icon, Delete02Icon, FilterIcon, PencilEdit02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { addLibraryTemplateAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { EmptyState } from "@/components/admin/page-header"
import { DataTableSearch } from "@/components/data-table/data-table-search"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { toast } from "@/lib/toast"
import {
  LIBRARY_CATEGORY_LABEL,
  LIBRARY_LANGUAGES,
  type MetaLibraryTemplate,
  addBlocker,
  customiseBlocker,
  industryLabel,
  isWebLink,
  libraryButtons,
  matchesSearch,
  needsLink,
  needsPhone,
  topicLabel,
  usecaseLabel,
} from "@/lib/whatsapp/meta-library"
import { TemplatePreview } from "./template-parts"

const ROOT = "/whatsapp/templates"
const PAGE = 60

type Category = MetaLibraryTemplate["category"]
type Option = { key: string; label: string; count: number }
type TopicGroup = { topic: string; label: string; options: Option[] }

const byLabel = <T extends { label: string }>(a: T, b: T) => a.label.localeCompare(b.label)
const toggled = (set: Set<string>, key: string) => {
  const next = new Set(set)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  return next
}

export function MetaLibrary({
  items,
  language,
  live,
  savedOn,
  connected,
  disabled,
  shop,
  added,
}: {
  items: MetaLibraryTemplate[]
  language: string
  /** From Meta just now, or Tany's saved copy (before the number is connected). */
  live: boolean
  savedOn: string
  connected: boolean
  disabled: boolean
  shop: { url: string; phone: string }
  /** Library names this business already added, as `name:language`. */
  added: string[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<Category>("utility")
  const [industries, setIndustries] = useState<Set<string>>(new Set())
  const [usecases, setUsecases] = useState<Set<string>>(new Set())
  const [shown, setShown] = useState(PAGE)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [using, setUsing] = useState<MetaLibraryTemplate | null>(null)

  const counts = useMemo(() => ({ utility: items.filter((t) => t.category === "utility").length, authentication: items.filter((t) => t.category === "authentication").length }), [items])
  // Category and search first; the industry counts come from there, and the use-case counts after the industry is applied.
  const searched = useMemo(() => items.filter((t) => t.category === category && matchesSearch(t, query)), [items, category, query])
  const industryOptions = useMemo<Option[]>(() => {
    const n = new Map<string, number>()
    for (const t of searched) for (const i of t.industry) n.set(i, (n.get(i) ?? 0) + 1)
    return [...new Set([...n.keys(), ...industries])].map((key) => ({ key, label: industryLabel(key), count: n.get(key) ?? 0 })).sort(byLabel)
  }, [searched, industries])
  const inIndustry = useMemo(() => (industries.size ? searched.filter((t) => t.industry.some((i) => industries.has(i))) : searched), [searched, industries])
  const topics = useMemo<TopicGroup[]>(() => {
    const groups = new Map<string, Map<string, number>>()
    const add = (topic: string, usecase: string, by: number) => {
      const g = groups.get(topic) ?? new Map<string, number>()
      g.set(usecase, (g.get(usecase) ?? 0) + by)
      groups.set(topic, g)
    }
    for (const t of inIndustry) add(t.topic, t.usecase, 1)
    // A ticked use case stays in the list even when the search hides all of it.
    for (const t of items) if (t.category === category && usecases.has(t.usecase)) add(t.topic, t.usecase, 0)
    return [...groups.entries()]
      .map(([topic, g]) => ({ topic, label: topicLabel(topic), options: [...g.entries()].map(([key, count]) => ({ key, label: usecaseLabel(key), count })).sort(byLabel) }))
      .sort(byLabel)
  }, [inIndustry, items, category, usecases])
  const results = usecases.size ? inIndustry.filter((t) => usecases.has(t.usecase)) : inIndustry
  const addedSet = useMemo(() => new Set(added), [added])
  const active = industries.size + usecases.size

  const reset = () => setShown(PAGE)
  const changeLanguage = (code: string) => {
    const next = new URLSearchParams(params.toString())
    next.set("view", "meta")
    next.set("lang", code)
    reset()
    router.push(`${pathname}?${next.toString()}`)
  }
  const clear = () => {
    setIndustries(new Set())
    setUsecases(new Set())
    reset()
  }

  const filters = (
    <FilterPanel
      category={category}
      counts={counts}
      onCategory={(c) => { setCategory(c); setUsecases(new Set()); setIndustries(new Set()); reset() }}
      industries={industryOptions}
      industriesOn={industries}
      onIndustry={(key) => { setIndustries((s) => toggled(s, key)); reset() }}
      topics={topics}
      usecasesOn={usecases}
      onUsecase={(key) => { setUsecases((s) => toggled(s, key)); reset() }}
    />
  )

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Meta&apos;s ready-made templates, the same list as WhatsApp Manager&apos;s Template library. Use one as it is and Meta approves it straight away, with no review.
        Customise it and it goes to Meta for review like your own.
        {live ? null : ` Showing Meta's list as saved on ${savedOn}; it updates from Meta once your number is connected.`}
      </p>

      <Card>
        <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <DataTableSearch value={query} onChange={(v) => { setQuery(v); reset() }} placeholder={`Search ${LIBRARY_CATEGORY_LABEL[category].toLowerCase()} templates`} className="sm:w-auto sm:flex-1" />
          <Select value={language} onValueChange={(v) => v && changeLanguage(String(v))}>
            <SelectTrigger size="sm" className="w-full sm:w-56" aria-label="Template language">
              <SelectValue>{LIBRARY_LANGUAGES.find((l) => l.code === language)?.label ?? language} templates</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {LIBRARY_LANGUAGES.map((l) => (
                <SelectItem key={l.code} value={l.code}>{l.label} templates</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <Card className="hidden lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          <CardContent>{filters}</CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm text-muted-foreground">Showing {Math.min(shown, results.length)} of {results.length} results</p>
            {active ? <Button size="sm" variant="ghost" onClick={clear}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />Clear filters</Button> : null}
            <Button size="sm" variant="outline" className="lg:hidden" onClick={() => setFiltersOpen(true)}><HugeiconsIcon icon={FilterIcon} strokeWidth={2} data-icon="inline-start" />{active ? `Filters (${active})` : "Filters"}</Button>
          </div>
          {results.length ? (
            <>
              <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {results.slice(0, shown).map((t) => (
                  <li key={t.id || `${t.name}-${t.language}`}>
                    <LibraryCard template={t} shop={shop} isAdded={addedSet.has(`${t.name}:${t.language}`)} disabled={disabled} onUse={() => setUsing(t)} />
                  </li>
                ))}
              </ul>
              {shown < results.length ? (
                <Button variant="outline" size="sm" className="w-fit self-center" onClick={() => setShown((n) => n + PAGE)}>Show more<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" /></Button>
              ) : null}
            </>
          ) : (
            <EmptyState title="No templates match" body={items.length ? "Try other words or clear the filters." : "Meta has no library templates in this language."} />
          )}
        </div>
      </div>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
            <SheetDescription>Showing {results.length} templates.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">{filters}</div>
        </SheetContent>
      </Sheet>

      <UseSheet template={using} shop={shop} connected={connected} onClose={() => setUsing(null)} />
    </div>
  )
}

/** The left column, as in WhatsApp Manager: Category, Industry, then every topic with its use cases. */
function FilterPanel({
  category,
  counts,
  onCategory,
  industries,
  industriesOn,
  onIndustry,
  topics,
  usecasesOn,
  onUsecase,
}: {
  category: Category
  counts: Record<Category, number>
  onCategory: (c: Category) => void
  industries: Option[]
  industriesOn: Set<string>
  onIndustry: (key: string) => void
  topics: TopicGroup[]
  usecasesOn: Set<string>
  onUsecase: (key: string) => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3" aria-labelledby="library-category">
        <h3 id="library-category" className="text-sm font-medium">Category</h3>
        <RadioGroup value={category} onValueChange={(v) => onCategory(v === "authentication" ? "authentication" : "utility")} aria-labelledby="library-category">
          {(["utility", "authentication"] as const).map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <RadioGroupItem value={c} />
              {LIBRARY_CATEGORY_LABEL[c]} ({counts[c]})
            </label>
          ))}
        </RadioGroup>
      </section>
      <Separator />
      <FilterGroup title="Industry" options={industries} on={industriesOn} onToggle={onIndustry} defaultOpen={false} />
      <Separator />
      <div className="flex flex-col gap-1">
        {topics.map((g) => (
          <FilterGroup key={g.topic} title={g.label} options={g.options} on={usecasesOn} onToggle={onUsecase} defaultOpen />
        ))}
      </div>
    </div>
  )
}

function FilterGroup({ title, options, on, onToggle, defaultOpen }: { title: string; options: Option[]; on: Set<string>; onToggle: (key: string) => void; defaultOpen: boolean }) {
  const ticked = options.filter((o) => on.has(o.key)).length
  return (
    <Collapsible defaultOpen={defaultOpen || ticked > 0}>
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 rounded-md py-2 text-left text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
        <span>{title}{ticked ? <span className="ml-1 text-muted-foreground">({ticked})</span> : null}</span>
        <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="flex flex-col gap-2.5 pt-1 pb-3">
          {options.map((o) => (
            <li key={o.key}>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <Checkbox className="mt-0.5" checked={on.has(o.key)} onCheckedChange={() => onToggle(o.key)} />
                <span>{o.label} <span className="text-muted-foreground">({o.count})</span></span>
              </label>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** One template as WhatsApp shows it, with Meta's name under it, like a WhatsApp Manager card. */
function LibraryCard({ template: t, shop, isAdded, disabled, onUse }: { template: MetaLibraryTemplate; shop: { url: string; phone: string }; isAdded: boolean; disabled: boolean; onUse: () => void }) {
  const addBlocked = addBlocker(t)
  const customBlocked = customiseBlocker(t)
  const buttons = libraryButtons(t, shop)
  return (
    <Card className="h-full">
      <CardContent className="flex flex-1 flex-col gap-3">
        <TemplatePreview
          className="flex-1"
          header={t.header}
          body={t.body}
          footer={t.footer}
          buttons={buttons.length ? buttons : t.buttons.map((b) => ({ type: "QUICK_REPLY" as const, text: b.text }))}
          examples={t.bodyParams}
          compact
        />
        <div className="flex items-center gap-2">
          <code className="mr-auto truncate text-xs text-muted-foreground">{t.name}</code>
          {isAdded ? <Badge variant="live">Added</Badge> : null}
        </div>
        {addBlocked && !disabled ? <p className="text-xs text-muted-foreground">{addBlocked}</p> : null}
      </CardContent>
      {disabled ? null : (
        <CardFooter className="gap-2">
          <Button size="sm" disabled={addBlocked !== null} onClick={onUse}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Use template</Button>
          {customBlocked ? null : (
            <Link href={`${ROOT}/new?library=${encodeURIComponent(t.name)}&lang=${encodeURIComponent(t.language)}`} className={buttonVariants({ size: "sm", variant: "outline" })} aria-label={`Customise ${t.name}`}><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />
              Customise
            </Link>
          )}
        </CardFooter>
      )}
    </Card>
  )
}

/** "Use template": the name and, when the template has them, the button's link and number. Then Meta adds it, approved. */
function UseSheet({ template, shop, connected, onClose }: { template: MetaLibraryTemplate | null; shop: { url: string; phone: string }; connected: boolean; onClose: () => void }) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [url, setUrl] = useState(shop.url)
  const [phone, setPhone] = useState(shop.phone)
  const [pending, start] = useTransition()
  const [forId, setForId] = useState<string | null>(null)
  // A different template opened: start again from its own name.
  if (template && forId !== template.id) {
    setForId(template.id)
    setName(template.name)
    setUrl(shop.url)
    setPhone(shop.phone)
  }
  const link = template ? needsLink(template) : false
  const call = template ? needsPhone(template) : false
  const ready = name.trim() && (!link || isWebLink(url)) && (!call || phone.replace(/\D/g, "").length >= 10)

  const add = () =>
    start(async () => {
      if (!template) return
      const result = await addLibraryTemplateAction({ library: template.name, language: template.language, name: name.trim(), url, phone })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Added to your templates. Meta approved it, so you can send it now.")
      onClose()
      router.push(`${ROOT}?view=mine`)
      router.refresh()
    })

  return (
    <Sheet open={template !== null} onOpenChange={(o) => { if (!o) onClose() }}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Use {template?.name}</SheetTitle>
          <SheetDescription>Meta wrote this template and approves it straight away. The words stay as they are; you fill in the values when you send it.</SheetDescription>
        </SheetHeader>
        {template ? (
          <FieldGroup className="px-6 pb-6">
            <Field>
              <FieldLabel htmlFor="library-name">Name in your templates</FieldLabel>
              <Input id="library-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} />
              <FieldDescription>Lowercase letters, numbers and underscores. Customers do not see it.</FieldDescription>
            </Field>
            {link ? (
              <Field>
                <FieldLabel htmlFor="library-url">Link for the &quot;{template.buttons.find((b) => b.type === "URL")?.text}&quot; button</FieldLabel>
                <Input id="library-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
                <FieldDescription>Your shop&apos;s link is filled in. Change it to the page this button should open.</FieldDescription>
              </Field>
            ) : null}
            {call ? (
              <Field>
                <FieldLabel htmlFor="library-phone">Number for the &quot;{template.buttons.find((b) => b.type === "PHONE_NUMBER")?.text}&quot; button</FieldLabel>
                <Input id="library-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91" />
              </Field>
            ) : null}
            <TemplatePreview header={template.header} body={template.body} footer={template.footer} buttons={libraryButtons(template, { url, phone })} examples={template.bodyParams} />
            {connected ? null : <p className="text-sm text-muted-foreground">Connect your WhatsApp number on the Setup tab first. Meta adds the template to your number&apos;s account.</p>}
            <Button className="w-fit" disabled={!connected || !ready || pending} onClick={add}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Adding..." : "Add to my templates"}</Button>
          </FieldGroup>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

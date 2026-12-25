"use client"

// The Auto-reply screen, laid out like the admin side's Automations screen: the list of automations (Automation, Trigger, Status,
// Replies) and the automation recipes to start from. Each opens the step builder on its own page.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useTransition } from "react"

import { deleteRuleAction, saveBotSettingsAction, setRuleAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { type ColDef, type CustomCellRendererProps, DataGrid, optionsFilter } from "@/components/data-table/data-grid"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/lib/toast"
import type { BotRecipe } from "@/lib/whatsapp/bot-brain"
import { PlayIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type AutomationRow = {
  id: string
  name: string
  trigger: string
  condition: string
  /** null: always answers (welcome and fallback). */
  on: boolean | null
  /** The setting that switches a built-in answer, or null for the shop's own automations. */
  setting: string | null
  custom: boolean
  replies: number
}

type Row = AutomationRow & { status: "on" | "off" | "always" }
type Ctx = { open: (row: Row) => void; toggle: (row: Row, on: boolean) => void; remove: (row: Row) => void; disabled: boolean }

const STATUS = { on: "On", off: "Off", always: "Always on" }
const ROOT = "/whatsapp/bot"

export function AutomationList({ automations, disabled }: { automations: AutomationRow[]; disabled: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (work: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const result = await work()
      if (result.ok) toast.success(done)
      else toast.error(result.error ?? "Something went wrong.")
      router.refresh()
    })

  const rows = useMemo<Row[]>(() => automations.map((a) => ({ ...a, status: a.on === null ? "always" : a.on ? "on" : "off" })), [automations])
  const triggers = useMemo(() => [...new Set(automations.map((a) => a.trigger))], [automations])
  const context: Ctx = {
    open: (row) => router.push(`${ROOT}/${row.id}`),
    toggle: (row, on) => run(() => (row.custom ? setRuleAction(row.id, on) : saveBotSettingsAction({ [row.setting as string]: on })), on ? `${row.name} is on.` : `${row.name} is off.`),
    remove: (row) => run(() => deleteRuleAction(row.id), "Automation deleted."),
    disabled: disabled || pending,
  }

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { field: "name", headerName: "Automation", minWidth: 200, flex: 1, cellClass: "font-medium", phone: "title" },
      {
        field: "trigger",
        headerName: "Trigger",
        minWidth: 200,
        flex: 1,
        phone: "line",
        valueGetter: ({ data }) => data?.trigger ?? "",
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) =>
          data ? (
            <div className="grid min-w-0 gap-0.5 py-1">
              <span className="truncate">{data.trigger}</span>
              {data.condition ? <span className="truncate text-xs text-muted-foreground">{data.condition}</span> : null}
            </div>
          ) : null,
        ...(optionsFilter({ options: triggers }) as Partial<ColDef<Row>>),
      },
      {
        field: "status",
        headerName: "Status",
        width: 130,
        phone: "end",
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) => (data ? <Badge variant={data.status === "off" ? "secondary" : "live"}>{STATUS[data.status]}</Badge> : null),
        ...(optionsFilter({ options: ["on", "off", "always"], labels: STATUS }) as Partial<ColDef<Row>>),
      },
      { field: "replies", headerName: "Replies", width: 110, phone: "hidden", valueFormatter: ({ value }) => Number(value).toLocaleString("en-IN") },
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
                { label: ctx.disabled ? "View" : "Edit", onClick: () => ctx.open(data) },
                data.on !== null && {
                  label: "Status",
                  disabled: ctx.disabled,
                  value: data.on ? "on" : "off",
                  options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
                  onSelect: (v: string) => ctx.toggle(data, v === "on"),
                },
                data.custom && {
                  label: "Delete",
                  destructive: true,
                  disabled: ctx.disabled,
                  confirm: { title: `Delete ${data.name}?`, description: "Customers who send its keywords get the built-in answers instead." },
                  onClick: () => ctx.remove(data),
                },
              ]}
            />
          ) : null,
      } as ColDef<Row>,
    ],
    [triggers],
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your automations</CardTitle>
        <CardDescription>Each answers customers who write to your number. Your own automations are checked first, then Tany&apos;s built-in answers.</CardDescription>
      </CardHeader>
      <CardContent>
        <DataGrid<Row> rows={rows} columns={columns} searchPlaceholder="Search automations..." noMatches="No automations match your filters." context={context} />
      </CardContent>
    </Card>
  )
}

/** Recipes, as on the admin side: a ready automation that sets up the trigger and the reply, to change before publishing. */
export function RecipeList({ recipes, disabled }: { recipes: BotRecipe[]; disabled: boolean }) {
  if (!recipes.length || disabled) return null
  return (
    <section className="flex flex-col gap-4">
      <div className="grid gap-1">
        <h2 className="type-section">Automation recipes</h2>
        <p className="text-sm text-muted-foreground">A recipe sets up when the automation runs and what it says. Change the words to suit you before publishing.</p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {recipes.map((r) => (
          <li key={r.key}>
            <Card className="h-full">
              <CardHeader>
                <CardTitle>{r.name}</CardTitle>
                <CardDescription>{r.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1">
                <dl className="grid gap-1 text-xs">
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-muted-foreground">When</dt>
                    <dd className="min-w-0">Keyword matched · {r.keywords.join(", ")}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-16 shrink-0 text-muted-foreground">Sends</dt>
                    <dd className="min-w-0">Send text message · in the menu as {r.menuTitle}</dd>
                  </div>
                </dl>
              </CardContent>
              <CardFooter>
                <Link href={`${ROOT}/new?recipe=${encodeURIComponent(r.key)}`} className={buttonVariants({ size: "sm", variant: "outline" })}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Use recipe</Link>
              </CardFooter>
            </Card>
          </li>
        ))}
      </ul>
      <Link href={`${ROOT}/new`} className={buttonVariants({ variant: "ghost", className: "w-fit" })}><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />Start from scratch instead</Link>
    </section>
  )
}

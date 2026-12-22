"use client"

import { MoreHorizontalIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Fragment, createContext, useContext, useEffect, useRef, useState } from "react"

import { startProgress } from "@/components/app/nav-progress"
import { usePhone } from "@/components/app/phone"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

type Common = { label: string; disabled?: boolean; testId?: string }

/** Does one thing, or goes somewhere. With `confirm`, it asks first. A `destructive` one sits below a line. */
type CommandAction = Common & { onClick?: () => void; href?: string; destructive?: boolean; confirm?: { title: string; description?: string }; options?: undefined }

/** Changes one value of the row: a submenu with the current choice ticked. */
type ChoiceAction = Common & { value: string; options: { value: string; label: string }[]; onSelect: (value: string) => void; destructive?: undefined }

export type RowAction = CommandAction | ChoiceAction

// tablecn's menu: small, narrow and only slightly rounded.
const PANEL = "w-40 rounded-md p-1"
const ITEM = "rounded-sm py-1 font-normal"

/** Set by the table around each row: where the row's "..." menu leaves what a click on the row should do. */
export const RowOpen = createContext<((open: (() => void) | null) => void) | null>(null)
/** Actions that only open the record. Anything that changes something is never run by a click on the row. */
const OPENS = new Set(["View", "Edit"])

/** The "..." at the end of a row, holding everything that can be done with it: a small menu, or a sheet from the bottom on a phone. */
export function DataTableRowActions({ label, actions, testId }: { label: string; actions: (RowAction | false | null | undefined)[]; testId?: string }) {
  const [asking, setAsking] = useState<CommandAction | null>(null)
  const [open, setOpen] = useState(false)
  // What the picked item does, run only once the menu has finished closing. Opening a pop-up (or a route's pop-up) while the
  // menu is still closing can send Base UI's menu store into an endless update loop (React error #185).
  const pending = useRef<(() => void) | null>(null)
  const pick = (run: (() => void) | undefined) => {
    pending.current = run ?? null
    setOpen(false)
  }
  const router = useRouter()
  const phone = usePhone()
  const setRowOpen = useContext(RowOpen)
  const opener = actions.find((a): a is CommandAction => Boolean(a && !a.options && !a.disabled && !a.destructive && !a.confirm && OPENS.has(a.label)))
  useEffect(() => {
    setRowOpen?.(opener ? () => {
          if (!opener.href) return opener.onClick?.()
          startProgress()
          router.push(opener.href)
        } : null)
  })
  const runPending = () => {
    const run = pending.current
    pending.current = null
    run?.()
  }
  const items = actions.filter((a): a is RowAction => Boolean(a))
  if (items.length === 0) return null
  const ordered = [...items.filter((a) => !a.destructive), ...items.filter((a) => a.destructive)]
  return (
    <div className="flex justify-end" data-row-opens={opener ? "" : undefined}>
      {phone ? (
        <ActionSheet label={label} testId={testId} open={open} onOpenChange={setOpen} onClosed={runPending} actions={ordered} onPick={(a) => pick(a.href ? () => { a.onClick?.(); startProgress(); router.push(a.href!) } : a.confirm ? () => setAsking(a) : a.onClick)} onChoose={(a, v) => pick(() => a.onSelect(v))} />
      ) : (
      <DropdownMenu
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(isOpen) => { if (!isOpen) runPending() }}
      >
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="data-popup-open:bg-muted" aria-label={label} data-testid={testId} />}>
          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={PANEL}>
          {ordered.map((a, i) => (
            <Fragment key={a.label}>
              {a.destructive && i > 0 && !ordered[i - 1].destructive ? <DropdownMenuSeparator /> : null}
              {a.options ? (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className={ITEM} disabled={a.disabled} data-testid={a.testId}>
                    {a.label}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className={PANEL}>
                    <DropdownMenuRadioGroup value={a.value} onValueChange={(v) => { if (v !== a.value) pick(() => a.onSelect(String(v))) }}>
                      {a.options.map((o) => (
                        <DropdownMenuRadioItem key={o.value} value={o.value} className={ITEM}>
                          {o.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : (
                <DropdownMenuItem
                  className={ITEM}
                  disabled={a.disabled}
                  onClick={a.href ? a.onClick : () => pick(a.confirm ? () => setAsking(a) : a.onClick)}
                  render={a.href ? <Link href={a.href} /> : undefined}
                  data-testid={a.testId}
                >
                  {a.label}
                </DropdownMenuItem>
              )}
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      )}
      <AlertDialog open={asking !== null} onOpenChange={(open) => { if (!open) setAsking(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking?.confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{asking?.confirm?.description ?? "This cannot be undone."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                asking?.onClick?.()
                setAsking(null)
              }}
            >
              {asking?.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

const SHEET_ROW = "flex min-h-13 w-full items-center gap-3 px-6 text-left text-base font-medium outline-none active:bg-muted focus-visible:bg-muted disabled:opacity-50"

function ActionSheet({
  label,
  testId,
  open,
  onOpenChange,
  onClosed,
  actions,
  onPick,
  onChoose,
}: {
  label: string
  testId?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onClosed: () => void
  actions: RowAction[]
  onPick: (a: CommandAction) => void
  onChoose: (a: ChoiceAction, value: string) => void
}) {
  return (
    <>
      <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label={label} aria-haspopup="dialog" data-testid={testId} onClick={() => onOpenChange(true)}>
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} className="size-5" />
      </Button>
      <Sheet open={open} onOpenChange={onOpenChange} onOpenChangeComplete={(isOpen) => { if (!isOpen) onClosed() }}>
        <SheetContent side="bottom" showCloseButton={false} className="gap-0">
          <SheetHeader className="pb-2">
            <SheetTitle>{label.replace(/^(More )?actions for (the )?/i, "").replace(/^./, (c) => c.toUpperCase())}</SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto pb-2">
            {actions.map((a) =>
              a.options ? (
                <div key={a.label} role="radiogroup" aria-label={a.label} className="border-y py-1">
                  <p className="px-6 pt-2 pb-1 text-xs font-medium text-muted-foreground">{a.label}</p>
                  {a.options.map((o) => (
                    <button key={o.value} type="button" role="radio" aria-checked={o.value === a.value} disabled={a.disabled} className={SHEET_ROW} onClick={() => (o.value === a.value ? onOpenChange(false) : onChoose(a, o.value))}>
                      <span className="flex-1">{o.label}</span>
                      {o.value === a.value ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-5 text-primary" /> : null}
                    </button>
                  ))}
                </div>
              ) : (
                <button key={a.label} type="button" disabled={a.disabled} data-testid={a.testId} className={cn(SHEET_ROW, a.destructive && "text-destructive")} onClick={() => onPick(a)}>
                  {a.label}
                </button>
              ),
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

/** The actions column on its own, for a list whose rows only open a page. */
export const rowActionsColumn = <T,>(cell: (row: T) => { label: string; actions: (RowAction | false | null | undefined)[] }) => ({
  colId: "actions",
  headerName: "",
  cellRenderer: ({ data }: { data: T | undefined }) => (data ? <DataTableRowActions {...cell(data)} /> : null),
  width: 56,
  sortable: false,
  filter: false as const,
  pinned: "right" as const,
})

"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { createErpApiKey, ignoreErpItem, linkErpItem, retryErpOrder, revokeErpApiKey } from "@/app/(admin)/(shell)/settings/erp/actions"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { SimpleTable } from "@/components/data-table/simple-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { toast } from "@/lib/toast"

import { ago } from "./erp-connect"
import { Copy01Icon, Key01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type LinkRow = { id: string; externalCode: string; externalName: string; itemId: string | null; itemName: string | null; matchedBy: string | null; ignored: boolean; lastPrice: number | null; lastStock: number | null }
export type ExportRow = { orderId: string; orderCode: string; status: string; externalNumber: string | null; lastError: string | null; updatedAt: Date }
export type RunRow = { id: string; trigger: string; ok: boolean; message: string; startedAt: Date }
export type KeyRow = { id: string; name: string; prefix: string; lastUsedAt: Date | null; createdAt: Date }

const rupees = (n: number | null) => (n === null ? "—" : `₹${n.toLocaleString("en-IN")}`)
const when = (d: Date) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })

function useAction() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) =>
    start(async () => {
      const result = await fn()
      if (!result.ok) return void toast.error(result.error)
      if (done) toast.success(done)
      router.refresh()
    })
  return { pending, run }
}

const MATCHED: Record<string, string> = { auto: "Matched by Tany", owner: "Linked by you", created: "Added from ERP" }

/** ERP items and the Tany product each one updates. Unmatched first; the owner links or ignores them. */
export function ItemLinksTable({ rows, products }: { rows: LinkRow[]; products: { id: string; name: string }[] }) {
  const { run } = useAction()
  const [linking, setLinking] = useState<LinkRow | null>(null)
  return (
    <>
      <SimpleTable
        searchPlaceholder="Search items..."
        empty="No items read yet. Use Sync now."
        columns={[{ title: "Item code" }, { title: "Item in your software" }, { title: "Price", align: "right" }, { title: "Stock", align: "right" }, { title: "Tany product" }, { title: "" }]}
        rows={rows.map((r) => ({
          id: r.id,
          cells: [
            <span key="c" className="font-mono text-xs">{r.externalCode}</span>,
            r.externalName,
            rupees(r.lastPrice),
            r.lastStock === null ? "—" : r.lastStock.toLocaleString("en-IN"),
            r.ignored ? (
              <Badge key="p" variant="secondary">Ignored</Badge>
            ) : r.itemId ? (
              <span key="p" className="grid">
                <span>{r.itemName ?? "Product"}</span>
                <span className="text-xs text-muted-foreground">{MATCHED[r.matchedBy ?? ""] ?? ""}</span>
              </span>
            ) : (
              <Badge key="p" variant="destructive">Not matched</Badge>
            ),
            <DataTableRowActions
              key="a"
              label={`Actions for ${r.externalName}`}
              actions={[
                { label: r.itemId ? "Change product" : "Link to a product", onClick: () => setLinking(r) },
                r.itemId ? { label: "Unlink", onClick: () => run(() => linkErpItem({ linkId: r.id, itemId: null }), "Unlinked.") } : null,
                { label: r.ignored ? "Stop ignoring" : "Ignore this item", onClick: () => run(() => ignoreErpItem({ linkId: r.id, ignored: !r.ignored })) },
              ]}
            />,
          ],
        }))}
      />
      <Sheet open={linking !== null} onOpenChange={(o) => { if (!o) setLinking(null) }}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Link “{linking?.externalName}”</SheetTitle>
            <SheetDescription>Choose the Tany product this item updates. Its price and stock will follow your software.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">
            <Command className="rounded-lg border">
              <CommandInput placeholder="Search products..." />
              <CommandList className="max-h-[60vh]">
                <CommandEmpty>No product found.</CommandEmpty>
                {products.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={`${p.name} ${p.id}`}
                    onSelect={() => {
                      const target = linking
                      setLinking(null)
                      if (target) run(() => linkErpItem({ linkId: target.id, itemId: p.id }), "Linked. Price and stock update on the next sync.")
                    }}
                  >
                    {p.name}
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

const EXPORT_STATUS: Record<string, { label: string; variant: "live" | "secondary" | "destructive" }> = {
  sent: { label: "Sent", variant: "live" },
  pending: { label: "Waiting", variant: "secondary" },
  failed: { label: "Not sent", variant: "destructive" },
  cancel_sent: { label: "Cancelled there", variant: "secondary" },
  skipped: { label: "Skipped", variant: "secondary" },
}

export function OrderExportsTable({ rows }: { rows: ExportRow[] }) {
  const { run } = useAction()
  return (
    <SimpleTable
      searchPlaceholder="Search orders..."
      empty="No online orders sent yet. Accepted orders are sent within a few minutes."
      columns={[{ title: "Order" }, { title: "Status" }, { title: "Number in your software" }, { title: "Problem" }, { title: "Updated" }, { title: "" }]}
      rows={rows.map((r) => {
        const s = EXPORT_STATUS[r.status] ?? EXPORT_STATUS.pending
        return {
          id: r.orderId,
          cells: [
            <span key="o" className="font-mono text-xs">{r.orderCode}</span>,
            <Badge key="s" variant={s.variant}>{s.label}</Badge>,
            r.externalNumber ?? "—",
            <span key="e" className="text-xs text-muted-foreground">{r.lastError ?? ""}</span>,
            when(r.updatedAt),
            <DataTableRowActions key="a" label={`Actions for order ${r.orderCode}`} actions={[r.status === "failed" ? { label: "Send again", onClick: () => run(() => retryErpOrder(r.orderId), "It will be sent on the next sync.") } : null]} />,
          ],
        }
      })}
    />
  )
}

const TRIGGER: Record<string, string> = { schedule: "Every 5 minutes", webhook: "Instant update", manual: "Sync now", api: "Tany API", agent: "Shop computer" }

export function SyncHistoryTable({ rows }: { rows: RunRow[] }) {
  return (
    <SimpleTable
      searchPlaceholder="Search history..."
      empty="Nothing synced yet."
      columns={[{ title: "When" }, { title: "How" }, { title: "Result" }, { title: "Details" }]}
      rows={rows.map((r) => ({
        id: r.id,
        cells: [when(r.startedAt), TRIGGER[r.trigger] ?? r.trigger, <Badge key="r" variant={r.ok ? "live" : "destructive"}>{r.ok ? "Done" : "Failed"}</Badge>, r.message],
      }))}
    />
  )
}

/** Keys for an ERP vendor using the Tany API. A key is shown once, when made. */
export function ApiKeysPanel({ rows, baseUrl }: { rows: KeyRow[]; baseUrl: string }) {
  const { pending, run } = useAction()
  const router = useRouter()
  const [name, setName] = useState("")
  const [made, setMade] = useState<string | null>(null)
  const [creating, start] = useTransition()
  return (
    <div className="grid gap-5">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          start(async () => {
            const result = await createErpApiKey(name)
            if (!result.ok) return void toast.error(result.error)
            setMade(result.key)
            setName("")
            router.refresh()
          })
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="erp-key-name">New key for</Label>
          <Input id="erp-key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tally partner" className="w-64" />
        </div>
        <Button type="submit" disabled={creating || pending}><HugeiconsIcon icon={Key01Icon} strokeWidth={2} data-icon="inline-start" />Make API key</Button>
      </form>
      {made ? (
        <div className="grid gap-1.5 rounded-lg border p-3">
          <div className="flex gap-2">
            <Input readOnly value={made} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(made); toast.success("Key copied.") }}><HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />Copy</Button>
          </div>
          <p className="text-xs text-muted-foreground">Copy it now and give it to your vendor privately. Tany shows it only once.</p>
        </div>
      ) : null}
      <SimpleTable
        searchPlaceholder="Search keys..."
        empty="No API keys yet."
        columns={[{ title: "Name" }, { title: "Key starts with" }, { title: "Last used" }, { title: "Made" }, { title: "" }]}
        rows={rows.map((k) => ({
          id: k.id,
          cells: [
            k.name,
            <span key="p" className="font-mono text-xs">{k.prefix}…</span>,
            ago(k.lastUsedAt),
            when(k.createdAt),
            <DataTableRowActions key="a" label={`Actions for ${k.name}`} actions={[{ label: "Revoke", destructive: true, confirm: { title: `Revoke “${k.name}”?`, description: "Anything using this key stops working at once." }, onClick: () => run(() => revokeErpApiKey(k.id), "Key revoked.") }]} />,
          ],
        }))}
      />
      <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <p className="font-medium">For your vendor</p>
        <pre className="overflow-x-auto text-xs leading-relaxed whitespace-pre text-muted-foreground">{`# Send items, prices and stock (up to 1000 per call)
POST ${baseUrl}/api/erp/v1/items
Authorization: Bearer <key>
{"items":[{"code":"RICE5","name":"Sona Masoori 5kg","price":420,"mrp":480,"stock":36,"hsn":"1006","gst":5}]}

# Read accepted online orders not booked yet
GET ${baseUrl}/api/erp/v1/orders?pending=1

# Say an order is booked (stock in your software now includes it)
POST ${baseUrl}/api/erp/v1/orders/<order code>/ack
{"erpNumber":"SO-0042"}`}</pre>
      </div>
    </div>
  )
}

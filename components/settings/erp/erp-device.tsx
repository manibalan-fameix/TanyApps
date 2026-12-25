"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { removeErpDevice, updateErpOptions } from "@/app/(admin)/(shell)/settings/erp/actions"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import type { ErpConnectionSettings, ErpDesktopSettings } from "@/lib/db/schema/erp"
import type { DeviceView } from "@/lib/erp/devices"
import type { AgentReader } from "@/lib/erp/profiles"
import { stockGodownsInEffect } from "@/lib/erp/godowns"
import { toast } from "@/lib/toast"

import { ago } from "./erp-mark"
import { EnterCodeForm } from "./erp-pair"
import { Copy01Icon, Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

/**
 * The shop computer running Tany Connect: online or not, what it found, and where online sales are booked in Tally. The
 * choices list what the computer read from Tally, so the owner picks rather than types.
 */
export function ShopComputerPanel({ device, settings, label, reader = "tally" }: { device: DeviceView | null; settings: ErpConnectionSettings; label: string; reader?: AgentReader }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [confirming, setConfirming] = useState(false)

  if (!device) {
    return (
      <div className="grid gap-3" data-testid="erp-device-waiting">
        <div>
          <p className="font-medium">Waiting for your shop computer</p>
          <p className="text-sm text-muted-foreground">Open Tany Connect on the computer where {label} runs. If it shows a code, enter it here.</p>
        </div>
        <EnterCodeForm />
      </div>
    )
  }

  const d = device.detected
  const facts = [d.software && d.version ? `${d.software} ${d.version}` : d.software, d.company, typeof d.itemCount === "number" ? `${d.itemCount.toLocaleString("en-IN")} items` : null, device.agentVersion ? `Tany Connect ${device.agentVersion}` : null].filter(Boolean)
  const problem = !device.lastSeenAt
    ? `Approved. Waiting for Tany Connect on ${device.name} to finish connecting: keep it open for a minute.`
    : !device.online
    ? `${device.name} has not checked in since ${ago(device.lastSeenAt)}. Is it switched on and connected to the internet? Online orders wait and are booked when it is back.`
    : d.reachable === false
      ? reader === "folder"
        ? `${device.name} is on, but cannot open the export folder${d.exportFolder ? ` ${d.exportFolder}` : ""}. Check the folder below.`
        : `${device.name} is on, but cannot reach ${label}. Open ${label} on that computer.`
      : d.problem || null

  return (
    <div className="grid gap-4" data-testid="erp-device">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{device.name}</p>
            <Badge variant={device.online ? "live" : device.lastSeenAt ? "destructive" : "secondary"}>{device.online ? "Online" : device.lastSeenAt ? "Offline" : "Connecting"}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">{facts.join(" · ") || device.os}</p>
          <p className="mt-1 text-xs text-muted-foreground">Last check-in {ago(device.lastSeenAt)}</p>
        </div>
        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={pending} onClick={() => setConfirming(true)}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />Remove computer</Button>
      </div>
      {problem ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{problem}</p> : null}

      {reader === "folder" ? (
        <ExportFolder key={settings.desktop?.exportFolder ?? ""} detected={d} chosen={settings.desktop?.exportFolder ?? ""} label={label} />
      ) : (
        <BookingForm key={JSON.stringify(settings.desktop ?? {})} detected={d} current={settings.desktop ?? {}} label={label} />
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {device.name}?</AlertDialogTitle>
            <AlertDialogDescription>Its key stops working at once. Prices and stock stay as they are now; online orders wait until a computer is connected again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={() => {
                setConfirming(false)
                start(async () => {
                  const result = await removeErpDevice(device.id)
                  if (!result.ok) return void toast.error(result.error)
                  toast.success(`${device.name} was removed.`)
                  router.refresh()
                })
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/**
 * Busy, Marg and other software: Tany Connect reads the newest stock report saved into a folder. Shows the folder to save
 * into, the last file read, and lets the owner pick another folder (a path on the shop computer).
 */
function ExportFolder({ detected, chosen, label }: { detected: DeviceView["detected"]; chosen: string; label: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [folder, setFolder] = useState(chosen)
  const watching = detected.exportFolder || chosen
  const last = detected.lastFile

  const save = () =>
    start(async () => {
      const result = await updateErpOptions({ desktop: { exportFolder: folder.trim() } })
      if (!result.ok) return void toast.error(result.error)
      toast.success("Saved. Your shop computer watches this folder from its next check-in.")
      router.refresh()
    })

  return (
    <div className="grid gap-4 rounded-lg border p-4">
      <div>
        <p className="font-medium">Stock from {label}</p>
        <p className="text-xs text-muted-foreground">
          In {label}, open your stock report with item names or codes, closing stock and selling price. Export it as Excel (.xlsx) or CSV into the folder below. Each time a new file is saved there, by hand or on a schedule, your online shop updates within a minute. Online orders are not entered in {label}: bill them there as usual.
        </p>
      </div>
      {watching ? (
        <div className="grid gap-1.5">
          <Label>Save the report into</Label>
          <div className="flex gap-2">
            <Input readOnly value={watching} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(watching); toast.success("Folder copied.") }}><HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />Copy</Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">The folder appears here once the shop computer checks in.</p>
      )}
      <p className="text-sm">
        {last ? (
          <>Last file read: <span className="font-medium">{last.name}</span>, {last.rows.toLocaleString("en-IN")} rows, saved {ago(new Date(last.at))}.</>
        ) : (
          <span className="text-muted-foreground">No report found in the folder yet.</span>
        )}
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="erp-export-folder">Use another folder</Label>
        <div className="flex flex-wrap gap-2">
          <Input id="erp-export-folder" value={folder} onChange={(e) => setFolder(e.target.value.slice(0, 260))} placeholder={"C:\\Busy\\Exports"} className="min-w-0 flex-1 font-mono text-xs" />
          <Button type="button" disabled={pending || folder.trim() === chosen} onClick={save}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving…" : "Save"}</Button>
        </div>
        <p className="text-xs text-muted-foreground">Only if {label} already exports somewhere else. Leave it empty to use Tany Connect&apos;s own folder.</p>
      </div>
    </div>
  )
}

type Field = { key: keyof ErpDesktopSettings; label: string; hint: string; options?: string[]; fallback?: string; emptyLabel?: string }

const DEFAULTS: ErpDesktopSettings = { voucherType: "Sales", numberPrefix: "TNY-", gstType: "intra" }
const TEXT_KEYS = ["company", "partyLedger", "salesLedger", "godown", "voucherType", "numberPrefix", "cgstLedger", "sgstLedger", "igstLedger", "deliveryLedger", "discountLedger", "tipLedger"] as const

/**
 * Where online sales go in Tally: the bill's own ledgers, then the ledgers for GST, delivery, discount and tips. Saved
 * together; Tany Connect picks the choices up at its next check-in. A bill always balances: the customer ledger is debited
 * the order's total, which is the items, less the discount, plus delivery, GST and tip.
 */
function BookingForm({ detected, current, label }: { detected: DeviceView["detected"]; current: ErpDesktopSettings; label: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [values, setValues] = useState<ErpDesktopSettings>({ ...DEFAULTS, ...current, stockGodowns: current.stockGodowns ?? [] })
  const ledgers = detected.ledgers

  const main: Field[] = [
    { key: "company", label: "Company", hint: `The ${label} company your shop's stock is in.`, options: detected.companies, fallback: detected.company ?? undefined },
    { key: "partyLedger", label: "Bill online sales to", hint: "A ledger like \"Tany Online Customers\", so online sales stand apart in your reports.", options: ledgers },
    { key: "salesLedger", label: "Sales ledger", hint: "Usually \"Sales Account\", or an \"Online Sales\" ledger.", options: ledgers },
    { key: "godown", label: "Bills take stock from", hint: "The godown online sales are taken out of.", options: detected.godowns, emptyLabel: "Main location" },
    { key: "voucherType", label: "Voucher type", hint: "Usually Sales.", options: detected.voucherTypes },
  ]
  const intra = (values.gstType ?? "intra") === "intra"
  const charges: Field[] = [
    ...(intra
      ? [
          { key: "cgstLedger", label: "CGST ledger", hint: "Like \"Output CGST\". Gets half of the order's GST.", options: ledgers },
          { key: "sgstLedger", label: "SGST ledger", hint: "Like \"Output SGST\". Gets the other half.", options: ledgers },
        ]
      : [{ key: "igstLedger", label: "IGST ledger", hint: "Like \"Output IGST\". Gets all of the order's GST.", options: ledgers }]),
    { key: "deliveryLedger", label: "Delivery charges ledger", hint: "Like \"Delivery Charges\". Needed for orders with a delivery fee.", options: ledgers },
    { key: "discountLedger", label: "Discount ledger", hint: "Like \"Discount Allowed\". Needed for orders with a coupon.", options: ledgers },
    { key: "tipLedger", label: "Tips ledger", hint: "Tips customers add for the delivery partner.", options: ledgers, emptyLabel: "Same as delivery" },
  ] as Field[]

  const set = (key: keyof ErpDesktopSettings, value: string) => setValues((v) => ({ ...v, [key]: value }))
  const changed = JSON.stringify({ ...DEFAULTS, ...current, stockGodowns: current.stockGodowns ?? [] }) !== JSON.stringify(values)

  const save = () =>
    start(async () => {
      const desktop: Record<string, string | string[]> = { gstType: values.gstType ?? "intra", stockGodowns: values.stockGodowns ?? [] }
      for (const key of TEXT_KEYS) desktop[key] = (values[key] as string | undefined) ?? ""
      const result = await updateErpOptions({ desktop })
      if (!result.ok) return void toast.error(result.error)
      toast.success("Saved. Your shop computer uses this from its next check-in.")
      router.refresh()
    })

  const missing = !values.partyLedger || !values.salesLedger
  const noGst = intra ? !values.cgstLedger || !values.sgstLedger : !values.igstLedger

  return (
    <div className="grid gap-4 rounded-lg border p-4">
      <div>
        <p className="font-medium">Where online sales are booked in {label}</p>
        <p className="text-xs text-muted-foreground">Each accepted online order becomes a sales bill with its Tany order code as the reference, and {label}&apos;s stock goes down by itself.</p>
      </div>
      {missing ? <p className="text-sm text-destructive">Choose the ledgers below. Until then, online orders wait and are not booked.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {main.map((f) => (
          <NameField key={f.key} field={f} value={(values[f.key] as string | undefined) ?? ""} onChange={(v) => set(f.key, v)} />
        ))}
        <div className="grid gap-1.5">
          <Label htmlFor="erp-prefix">Bill number starts with</Label>
          <Input id="erp-prefix" value={values.numberPrefix ?? ""} onChange={(e) => set("numberPrefix", e.target.value.replace(/[^A-Za-z0-9/_-]/g, "").slice(0, 12))} placeholder="TNY-" className="w-32 font-mono" />
          <p className="text-xs text-muted-foreground">Used when the voucher type is numbered by hand. With automatic numbering, {label} gives the bill its own number, and Tany shows that number under Orders.</p>
        </div>
        <StockGodowns
          godowns={[...new Set([...(detected.godowns ?? []), ...(values.stockGodowns ?? [])])]}
          values={values}
          onChange={(stockGodowns) => setValues((v) => ({ ...v, stockGodowns }))}
        />
      </div>

      <Separator />
      <div>
        <p className="font-medium">GST, delivery and discounts</p>
        <p className="text-xs text-muted-foreground">Items go to the sales ledger at their price before tax. GST, delivery fees, coupon discounts and tips each go to their own ledger, so the bill matches what the customer paid.</p>
      </div>
      {noGst ? <p className="text-sm text-muted-foreground">Orders with GST wait until the GST ledgers are chosen. Orders without GST are booked as usual.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="erp-gst-type">Online customers are</Label>
          <Select
            items={[{ value: "intra", label: "In my state (CGST + SGST)" }, { value: "inter", label: "In other states (IGST)" }]}
            value={values.gstType ?? "intra"}
            onValueChange={(v) => setValues((x) => ({ ...x, gstType: v === "inter" ? "inter" : "intra" }))}
          >
            <SelectTrigger id="erp-gst-type" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="intra">In my state (CGST + SGST)</SelectItem>
              <SelectItem value="inter">In other states (IGST)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Most shops deliver within their own state.</p>
        </div>
        {charges.map((f) => (
          <NameField key={f.key} field={f} value={(values[f.key] as string | undefined) ?? ""} onChange={(v) => set(f.key, v)} />
        ))}
      </div>
      <Button type="button" className="w-fit" disabled={pending || !changed} onClick={save}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving…" : "Save"}</Button>
    </div>
  )
}

/**
 * The godowns whose stock is added together for the online shop. None ticked: the bill godown's stock, or every godown's
 * total when there is no bill godown. Hidden until the computer has listed Tally's godowns.
 */
function StockGodowns({ godowns, values, onChange }: { godowns: string[]; values: ErpDesktopSettings; onChange: (list: string[]) => void }) {
  if (godowns.length < 2) return null
  const ticked = values.stockGodowns ?? []
  const effect = stockGodownsInEffect(values)
  const summary = ticked.length
    ? `Online stock is ${effect.join(" + ")}${effect.length > 1 ? ", added together" : ""}.`
    : effect.length
      ? `None ticked, so online stock is ${effect[0]}'s stock.`
      : "None ticked, so online stock is the total of all godowns."
  const toggle = (g: string, on: boolean) => onChange(on ? [...ticked, g] : ticked.filter((x) => x !== g))
  return (
    <div className="grid gap-2 sm:col-span-2">
      <Label>Stock shown online</Label>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {godowns.map((g) => (
          <label key={g} className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={ticked.includes(g)} onCheckedChange={(v) => toggle(g, v === true)} />
            {g}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{summary} Tick the godowns that stock online orders.</p>
    </div>
  )
}

/** A choice from what Tally has, or a typed name while the computer has not reported the list yet. */
function NameField({ field, value, onChange }: { field: Field; value: string; onChange: (v: string) => void }) {
  const id = `erp-${field.key}`
  const options = [...new Set([...(field.options ?? []), ...(field.fallback ? [field.fallback] : []), ...(value ? [value] : [])])]
  const NONE = "__none__"
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      {options.length ? (
        <Select
          items={[...(field.emptyLabel ? [{ value: NONE, label: field.emptyLabel }] : []), ...options.map((o) => ({ value: o, label: o }))]}
          value={value || (field.emptyLabel ? NONE : null)}
          onValueChange={(v) => onChange(!v || v === NONE ? "" : String(v))}
        >
          <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Choose…" /></SelectTrigger>
          <SelectContent>
            {field.emptyLabel ? <SelectItem value={NONE}>{field.emptyLabel}</SelectItem> : null}
            {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value.slice(0, 120))} placeholder={field.emptyLabel ?? "Name as in Tally"} />
      )}
      <p className="text-xs text-muted-foreground">{field.hint}</p>
    </div>
  )
}

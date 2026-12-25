"use client"

import { SwitchRow } from "@/components/admin/switch-row"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"

import { connectErp, createWebhookLink, disconnectErpAction, syncErpNow, updateErpOptions } from "@/app/(admin)/(shell)/settings/erp/actions"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import type { ErpConnectionSettings } from "@/lib/db/schema/erp"
import type { DeviceView } from "@/lib/erp/devices"
import type { ConnectDownloads } from "@/lib/erp/downloads"
import { ERP_PROFILES, ERP_PROVIDERS, agentReader, isAgentProvider, type AgentProvider, type ErpProvider } from "@/lib/erp/profiles"
import { toast } from "@/lib/toast"

import { ShopComputerPanel } from "./erp-device"
import { ago, ErpMark } from "./erp-mark"

export { ago, ErpMark } from "./erp-mark"
import { EnterCodeForm, SOFTWARE_HINT_KEY } from "./erp-pair"
import { Add01Icon, Copy01Icon, Download04Icon, Link04Icon, PlayIcon, RefreshIcon, Tick02Icon, Unlink03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type ConnectionProps = {
  id: string
  provider: ErpProvider
  accountLabel: string
  status: string
  settings: ErpConnectionSettings
  lastSyncAt: Date | null
  lastError: string | null
  hasWebhook: boolean
}

const ROUTE_LABEL = { cloud: "Online", desktop: "On your PC", link: "Any software" } as const

/** Every software, as cards: the ones that connect now first, then the ones coming next. */
export function ErpCatalogue({ connected, oauthReady, download }: { connected: ConnectionProps | null; oauthReady: boolean; download: ConnectDownloads }) {
  const [open, setOpen] = useState<ErpProvider | null>(null)
  const live = ERP_PROVIDERS.filter((p) => ERP_PROFILES[p].availability === "live")
  const soon = ERP_PROVIDERS.filter((p) => ERP_PROFILES[p].availability === "soon")
  const card = (p: ErpProvider) => {
    const profile = ERP_PROFILES[p]
    const isCurrent = connected?.provider === p
    return (
      <button
        key={p}
        type="button"
        onClick={() => setOpen(p)}
        className="flex min-h-28 flex-col gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid={`erp-card-${p}`}
      >
        <div className="flex items-start gap-3">
          <ErpMark provider={p} />
          <div className="min-w-0 flex-1">
            <p className="font-medium leading-tight">{profile.label}</p>
            <p className="mt-1 text-xs text-muted-foreground">{profile.blurb}</p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap gap-1.5">
          {isCurrent ? <Badge variant="live">Connected</Badge> : profile.availability === "live" ? <Badge variant="secondary">Connect</Badge> : <Badge variant="secondary">Coming soon</Badge>}
          <Badge variant="ghost" className="text-muted-foreground">{ROUTE_LABEL[profile.route]}</Badge>
        </div>
      </button>
    )
  }
  return (
    <div className="grid gap-6">
      <section className="grid gap-3">
        <div>
          <h2 className="type-subsection">Ready to connect</h2>
          <p className="text-sm text-muted-foreground">Prices and stock come from your software. Online orders go back to it.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{live.map(card)}</div>
      </section>
      <section className="grid gap-3">
        <div>
          <h2 className="type-subsection">Coming next</h2>
          <p className="text-sm text-muted-foreground">Until these connect, use &ldquo;Paste a link&rdquo; with a stock export.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{soon.map(card)}</div>
      </section>
      <ConnectSheet provider={open} connected={connected} oauthReady={oauthReady} download={download} onClose={() => setOpen(null)} onSwitch={setOpen} />
    </div>
  )
}

function ConnectSheet({ provider, connected, oauthReady, download, onClose, onSwitch }: { provider: ErpProvider | null; connected: ConnectionProps | null; oauthReady: boolean; download: ConnectDownloads; onClose: () => void; onSwitch: (p: ErpProvider) => void }) {
  const router = useRouter()
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const profile = provider ? ERP_PROFILES[provider] : null
  const replacing = connected && provider && connected.provider !== provider ? ERP_PROFILES[connected.provider].label : null
  useEffect(() => {
    // Remembered for the approval page Tany Connect opens, so it starts with this software.
    if (provider && isAgentProvider(provider)) window.localStorage.setItem(SOFTWARE_HINT_KEY, provider)
  }, [provider])

  const close = () => {
    setValues({})
    setError("")
    onClose()
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!provider) return
    start(async () => {
      const result = await connectErp({ provider, credentials: values })
      if (!result.ok) return setError(result.error)
      toast.success(`${ERP_PROFILES[provider].label} is connected.`, { description: `${result.accountLabel}. The first sync starts now.` })
      close()
      router.refresh()
    })
  }

  return (
    <Sheet open={provider !== null} onOpenChange={(o) => { if (!o) close() }}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        {profile && provider ? (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <ErpMark provider={provider} />
                <div>
                  <SheetTitle>{profile.availability === "live" ? `Connect ${profile.label}` : profile.label}</SheetTitle>
                  <SheetDescription>{profile.blurb}</SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <div className="grid gap-5 px-6 pb-6">
              <ol className="grid list-decimal gap-1.5 pl-5 text-sm text-muted-foreground">
                {profile.steps.map((s) => <li key={s} className="break-words">{s}</li>)}
              </ol>

              {isAgentProvider(provider) ? (
                <div className="grid gap-4">
                  {replacing ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Connecting a shop computer replaces your {replacing} connection. Its item links and history are removed; your products stay.</p> : null}
                  <ConnectDownload download={download} software={profile.label} />
                  <div className="grid gap-2">
                    <p className="text-sm text-muted-foreground">Already installed, or approving from your phone?</p>
                    <EnterCodeForm />
                  </div>
                </div>
              ) : profile.availability === "soon" ? (
                <div className="grid gap-3 rounded-lg border p-3 text-sm">
                  <p className="text-muted-foreground">{profile.label} is coming in a later update. Meanwhile, keep stock in step with a shared sheet.</p>
                  <Button type="button" variant="outline" className="w-fit" onClick={() => onSwitch("feed")}><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />Use &ldquo;Paste a link&rdquo;</Button>
                </div>
              ) : (
                <>
                  {replacing ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">This replaces your {replacing} connection. Its item links and history are removed; your products stay.</p> : null}
                  {profile.oauth === "zoho" && oauthReady ? (
                    <div className="grid gap-3">
                      <Button render={<a href={`/api/erp/zoho/start?product=${provider === "zoho_inventory" ? "inventory" : "books"}`} />} nativeButton={false}>Sign in with Zoho</Button>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground"><Separator className="flex-1" />or paste Self Client keys<Separator className="flex-1" /></div>
                    </div>
                  ) : null}
                  {provider === "tany_api" ? (
                    <form onSubmit={submit} className="grid gap-3">
                      <p className="text-sm text-muted-foreground">Turn on the Tany API, then make a key for your vendor under the API keys tab.</p>
                      {error ? <p className="text-sm text-destructive">{error}</p> : null}
                      <Button type="submit" disabled={pending} className="w-fit"><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />Turn on Tany API</Button>
                    </form>
                  ) : (
                    <form onSubmit={submit} className="grid gap-4">
                      {profile.fields.map((field) => (
                        <div key={field.key} className="grid gap-1.5">
                          <Label htmlFor={`erp-${field.key}`}>{field.label}{field.optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}</Label>
                          <Input
                            id={`erp-${field.key}`}
                            type={field.secret ? "password" : field.url ? "url" : "text"}
                            value={values[field.key] ?? ""}
                            onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                            placeholder={field.placeholder}
                            autoComplete={field.secret ? "new-password" : "off"}
                            required={!field.optional}
                          />
                          {field.help ? <p className="text-xs text-muted-foreground">{field.help}</p> : null}
                        </div>
                      ))}
                      <p className="text-xs text-muted-foreground">Tany checks these with {profile.label} before saving. Keys are encrypted under your shop&apos;s own key and never shown again.</p>
                      {error ? <p className="text-sm text-destructive">{error}</p> : null}
                      <Button type="submit" disabled={pending} className="w-fit"><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Checking…" : "Test and connect"}</Button>
                    </form>
                  )}
                </>
              )}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

const STATUS: Record<string, { label: string; variant: "live" | "secondary" | "destructive" }> = {
  connected: { label: "Live", variant: "live" },
  paused: { label: "Paused", variant: "secondary" },
  needs_attention: { label: "Needs attention", variant: "destructive" },
}

/** The connected software: health, Sync now, and what the sync is allowed to do. */
export function ConnectionPanel({ connection, unmatched, device }: { connection: ConnectionProps; unmatched: number; device?: DeviceView | null }) {
  const router = useRouter()
  const profile = ERP_PROFILES[connection.provider]
  const [pending, start] = useTransition()
  const [webhook, setWebhook] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const status = STATUS[connection.status] ?? STATUS.connected
  const s = connection.settings

  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) =>
    start(async () => {
      const result = await fn()
      if (!result.ok) return void toast.error(result.error)
      if (done) toast.success(done)
      router.refresh()
    })

  const syncNow = () =>
    start(async () => {
      const result = await syncErpNow()
      if (!result.ok) return void toast.error("Sync did not finish", { description: result.error })
      toast.success("Synced", { description: result.message })
      router.refresh()
    })

  const option = (patch: Parameters<typeof updateErpOptions>[0]) => act(() => updateErpOptions(patch))
  const agent = isAgentProvider(connection.provider)

  return (
    <div className="grid gap-5 rounded-xl border p-4" data-testid="erp-connection">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <ErpMark provider={connection.provider} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{profile.label}</p>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <p className="mt-0.5 break-all text-sm text-muted-foreground">{connection.accountLabel}</p>
            <p className="mt-1 text-xs text-muted-foreground">Last synced {ago(connection.lastSyncAt)}{unmatched ? ` · ${unmatched} item(s) to match` : ""}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {connection.provider !== "tany_api" ? <Button type="button" onClick={syncNow} disabled={pending || connection.status === "paused"}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />{pending ? "Working…" : "Sync now"}</Button> : null}
          <Button type="button" variant="outline" disabled={pending} onClick={() => option({ status: connection.status === "paused" ? "connected" : "paused" })}><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />{connection.status === "paused" ? "Resume" : "Pause"}</Button>
          <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={pending} onClick={() => setConfirming(true)}><HugeiconsIcon icon={Unlink03Icon} strokeWidth={2} data-icon="inline-start" />Disconnect</Button>
        </div>
      </div>

      {connection.lastError ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{connection.lastError}</p> : null}

      {agent ? (
        <>
          <Separator />
          <ShopComputerPanel device={device ?? null} settings={s} label={profile.label} reader={agentReader(connection.provider as AgentProvider)} />
        </>
      ) : null}

      <Separator />

      <div className="grid gap-4">
        <SwitchRow id="erp-pull" label={`Take prices and stock from ${profile.label}`} hint="Tany keeps your photos, descriptions and categories. Units sold online and not yet in your software are kept aside, so nothing is sold twice." checked={s.pullItems !== false} disabled={pending || connection.provider === "tany_api"} onChange={(v) => option({ pullItems: v })} />
        {profile.pushesOrders ? <SwitchRow id="erp-push" label={`Send online orders to ${profile.label}`} hint="Accepted orders are sent with their Tany order code as the reference. Cancelling in Tany cancels it there too." checked={s.pushOrders !== false} disabled={pending} onChange={(v) => option({ pushOrders: v })} /> : null}
        <SwitchRow id="erp-create" label={`Add new items from ${profile.label} to the shop`} hint={`An item added in ${profile.label} goes live on the next sync, with its price, stock and tax, in the category of its group. Add a photo from Products whenever you like. Items without a selling price stay hidden until they have one.`} checked={s.createMissing !== false} disabled={pending} onChange={(v) => option({ createMissing: v })} />
        <SafetyStock value={s.safetyStock ?? 0} disabled={pending} onSave={(n) => option({ safetyStock: n })} />
        {profile.pushesOrders && connection.provider !== "odoo" && !agent ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Label>Online orders become</Label>
              <p className="text-xs text-muted-foreground">An invoice also takes the stock out at once.</p>
            </div>
            <Select items={[{ value: "sales_order", label: "Sales orders" }, { value: "invoice", label: "Invoices" }]} value={s.orderDocument ?? "sales_order"} onValueChange={(v) => option({ orderDocument: v as "sales_order" | "invoice" })}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="sales_order">Sales orders</SelectItem>
                <SelectItem value="invoice">Invoices</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {profile.webhooks ? (
        <>
          <Separator />
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Label>Instant updates</Label>
                <p className="text-xs text-muted-foreground">Without this, Tany checks every 5 minutes. With it, {profile.label} tells Tany the moment an item changes.</p>
              </div>
              <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => {
                const result = await createWebhookLink()
                if (!result.ok) return void toast.error(result.error)
                setWebhook(result.url)
              })}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />{connection.hasWebhook ? "Make a new link" : "Make webhook link"}</Button>
            </div>
            {webhook ? (
              <div className="grid gap-1.5">
                <div className="flex gap-2">
                  <Input readOnly value={webhook} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
                  <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(webhook); toast.success("Link copied.") }}><HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />Copy</Button>
                </div>
                <p className="text-xs text-muted-foreground">Copy it now: it is shown only once. Making a new link stops this one working.</p>
              </div>
            ) : connection.hasWebhook ? <p className="text-xs text-muted-foreground">A webhook link is set up.</p> : null}
          </div>
        </>
      ) : null}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {profile.label}?</AlertDialogTitle>
            <AlertDialogDescription>Prices and stock stop updating and orders stop being sent. Your products stay as they are now.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={() => { setConfirming(false); act(disconnectErpAction, `${profile.label} was disconnected.`) }}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** Units kept for the counter: the online shop shows sold out this many units early. */
function SafetyStock({ value, disabled, onSave }: { value: number; disabled?: boolean; onSave: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  const n = Number(draft)
  const valid = draft !== "" && Number.isInteger(n) && n >= 0 && n <= 1000
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <Label htmlFor="erp-safety">Keep back for the counter</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">Show sold out online when only this many are left, so the last units are not sold twice. 0 sells every unit online.</p>
      </div>
      <div className="flex items-center gap-2">
        <Input id="erp-safety" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))} className="w-20 text-right" />
        <Button type="button" variant="outline" disabled={disabled || !valid || n === value} onClick={() => onSave(n)}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Save</Button>
      </div>
    </div>
  )
}

/** The Tany Connect download: the Microsoft Store for Windows 10 and 11, the installer for Windows 7 and 8. */
function ConnectDownload({ download, software }: { download: ConnectDownloads; software: string }) {
  const { installer, store, windows } = download
  const storeFirst = !!store && windows !== "old"
  const storeButton = store ? (
    <Button key="store" variant={storeFirst ? "default" : "outline"} className="w-fit" render={<a href={store} target="_blank" rel="noopener noreferrer" />} nativeButton={false}><HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
      Get it from Microsoft Store
    </Button>
  ) : null
  const installerButton = installer ? (
    <Button key="installer" variant={storeFirst ? "outline" : "default"} className="w-fit" render={<a href={installer} download />} nativeButton={false}><HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
      {store ? "Download for Windows 7 or 8" : "Download Tany Connect"}
    </Button>
  ) : null
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <p className="text-sm font-medium">Tany Connect for Windows</p>
      <p className="text-xs text-muted-foreground">
        {store
          ? `Get it on the computer where ${software} runs. Windows 10 and 11: from the Microsoft Store, which installs it without security warnings and keeps it up to date. Windows 7 and 8: download the installer.`
          : `Windows 7 or later. Download it on the computer where ${software} runs. It installs in one click and needs no settings.`}
      </p>
      {storeButton || installerButton ? (
        <div className="flex flex-wrap gap-2">{storeFirst ? [storeButton, installerButton] : [installerButton, storeButton]}</div>
      ) : (
        <Button className="w-fit" disabled><HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />Download coming soon</Button>
      )}
    </div>
  )
}

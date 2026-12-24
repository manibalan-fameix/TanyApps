"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { createBranch, saveAsksFirst, saveBranchName, saveBranchShown } from "@/app/(admin)/(shell)/settings/branches/actions"
import { PlanPicker } from "@/components/billing/plan-picker"
import { authorisePayment } from "@/components/billing/razorpay-checkout"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { SimpleTable } from "@/components/data-table/simple-table"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { useNewParam } from "@/hooks/use-new-param"
import { selectBusiness } from "@/lib/auth/actions"
import { branchStatus, type BrandPagePlace, suggestBranchSlug } from "@/lib/dealers/branches"
import { BRANCH_TRIAL_DAYS, getPlan, type BillingCycle, type SellablePlanKey } from "@/lib/plans"
import type { BranchView } from "@/lib/tenant/branches"
import { toast } from "@/lib/toast"
import { Add01Icon, ArrowUpRight01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const PLACE: Record<BrandPagePlace, string> = { shown: "Shown", hidden: "Hidden", "no-pin": "Needs a map pin", offline: "Offline" }

/** Every branch with its plan and payment. Used on the Branches and Billing pages. */
export function BranchTable({ branches, currentId, brandPage = false }: { branches: BranchView[]; currentId: string; /** Also say, and let the owner change, which branches the brand page lists. */ brandPage?: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const open = (id: string, page?: "billing" | "location") => start(() => selectBusiness(id, page))
  const rename = () =>
    start(async () => {
      if (!renaming) return
      const res = await saveBranchName(renaming.id, renaming.name)
      if (!res.ok) return void toast.error(res.error)
      toast.success("Branch renamed.")
      setRenaming(null)
      router.refresh()
    })
  const show = (b: BranchView, shown: boolean) =>
    start(async () => {
      const res = await saveBranchShown(b.id, shown)
      if (!res.ok) return void toast.error(res.error)
      toast.success(shown ? `${b.name} is no longer hidden.` : `${b.name} is hidden from your brand page.`)
      router.refresh()
    })
  // One branch on its own has no brand page.
  const withPage = brandPage && branches.length > 1
  return (
    <>
      <SimpleTable
        searchPlaceholder="Search branches..."
        empty="No branches yet."
        columns={[{ title: "Branch" }, { title: "City" }, { title: "Plan" }, { title: "Status" }, { title: "Payment" }, ...(withPage ? [{ title: "Brand page" }] : []), { title: "", className: "w-12" }]}
        rows={branches.map((b) => {
          const status = branchStatus(b.state)
          const paid = !["free", "legacy", "pilot"].includes(b.state.phase)
          return {
            id: b.id,
            cells: [
              <div key="name" className="min-w-36">
                <p className="font-medium">{b.name}</p>
                <p className="text-xs text-muted-foreground">{[b.isMain && b.linked ? "Main branch" : "", b.id === currentId ? "Open now" : ""].filter(Boolean).join(" · ") || b.displayName}</p>
              </div>,
              b.city,
              <span key="plan">
                {getPlan(b.plan).label}
                {paid ? <span className="text-muted-foreground"> · {b.billingCycle === "yearly" ? "Yearly" : "Monthly"}</span> : null}
              </span>,
              <div key="status" className="flex flex-wrap items-center gap-2">
                <Badge variant={b.state.hasAccess && !b.state.paymentIssue ? "live" : "destructive"}>{status.label}</Badge>
                <span className="text-xs text-muted-foreground">{status.detail}</span>
              </div>,
              status.needsPayment ? "Not set up" : paid ? "Set up" : "Not needed",
              ...(withPage ? [PLACE[b.brandPage]] : []),
              <DataTableRowActions
                key="actions"
                label={`Actions for ${b.name}`}
                actions={[
                  { label: "Open branch", disabled: pending || b.id === currentId, onClick: () => open(b.id) },
                  { label: "Billing", disabled: pending, onClick: () => open(b.id, "billing") },
                  withPage && b.brandPage === "no-pin" && { label: "Set map pin", disabled: pending, onClick: () => open(b.id, "location") },
                  withPage && { label: "Brand page", disabled: pending, value: b.brandPage === "hidden" ? "hidden" : "shown", options: [{ value: "shown", label: "Shown" }, { value: "hidden", label: "Hidden" }], onSelect: (v: string) => show(b, v === "shown") },
                  b.linked && { label: "Rename", disabled: pending, onClick: () => setRenaming({ id: b.id, name: b.name }) },
                ]}
              />,
            ],
          }
        })}
      />
      <Sheet open={renaming !== null} onOpenChange={(next) => { if (!next) setRenaming(null) }}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Rename branch</SheetTitle>
            <SheetDescription>Customers see this name on your brand page. To change the name on the branch&apos;s own page, open the branch and go to Business details.</SheetDescription>
          </SheetHeader>
          <FieldGroup className="px-6">
            <Field>
              <FieldLabel htmlFor="rename-branch">Branch name</FieldLabel>
              <Input id="rename-branch" maxLength={40} value={renaming?.name ?? ""} onChange={(e) => setRenaming((r) => (r ? { ...r, name: e.target.value } : r))} />
            </Field>
          </FieldGroup>
          <SheetFooter>
            <Button disabled={pending} onClick={rename}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving..." : "Save"}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}

/** The brand's one public address, and whether customers meet it before the main branch's own page. */
export function BrandPageCard({ shown, asksFirst, mainName, mainUrl, pageUrl }: { /** How many branches it lists. */ shown: number; asksFirst: boolean; mainName: string; mainUrl: string; pageUrl: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const address = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "")
  const save = (on: boolean) =>
    start(async () => {
      const res = await saveAsksFirst(on)
      if (!res.ok) return void toast.error(res.error)
      toast.success(on ? "Customers now choose a branch first." : `Your main address opens ${mainName} again.`)
      router.refresh()
    })
  return (
    <Card>
      <CardHeader>
        <CardTitle>Brand page</CardTitle>
        <CardDescription className="wrap-anywhere">
          {shown > 1 ? `One page where customers find their nearest branch: ${address(pageUrl)}` : "One page where customers find their nearest branch. It opens once two branches are online with a map pin."}
        </CardDescription>
        {shown > 1 ? <CardAction><a href={pageUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>View page<HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></a></CardAction> : null}
      </CardHeader>
      <CardContent>
        <Field orientation="horizontal">
          <div className="flex-1">
            <FieldLabel htmlFor="asks-first">Ask customers to choose a branch first</FieldLabel>
            <FieldDescription className="wrap-anywhere">{address(mainUrl)} shows your branches before it opens {mainName}. If you connect your own domain to {mainName}, it does the same.</FieldDescription>
          </div>
          <Switch id="asks-first" checked={asksFirst} disabled={pending} onCheckedChange={save} />
        </Field>
      </CardContent>
    </Card>
  )
}

const EMPTY = "empty"

/** The form for a new branch. It is added first, then Razorpay opens to set up the payment for its own plan. */
export function AddBranchButton({
  branches,
  current,
  industry,
  itemsWord,
  rootDomain,
}: {
  branches: Pick<BranchView, "id" | "name" | "items" | "linked">[]
  /** The open business. `slug` is the main branch's, which new addresses start from. */
  current: { id: string; name: string; slug: string; city: string; phone: string; colour: string }
  industry: string
  /** "dishes" or "products". */
  itemsWord: string
  rootDomain: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)
  const first = !branches.some((b) => b.linked)
  const blank = { mainName: current.city, name: "", slug: "", city: current.city, copyFrom: current.id, plan: "starter" as SellablePlanKey, cycle: "monthly" as BillingCycle }
  const [v, setV] = useState(blank)
  const [slugEdited, setSlugEdited] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const show = () => {
    setV(blank)
    setSlugEdited(false)
    setErrors({})
    setOpen(true)
  }
  useNewParam(show)
  const set = (values: Partial<typeof v>) => setV((now) => ({ ...now, ...values }))
  const slug = slugEdited ? v.slug : suggestBranchSlug(current.slug, v.name)
  const sources = [...branches.map((b) => ({ value: b.id, label: `${b.name} (${b.items.toLocaleString("en-IN")} ${itemsWord})` })), { value: EMPTY, label: "Start empty" }]

  const submit = () =>
    start(async () => {
      setErrors({})
      const res = await createBranch({ ...v, slug, mainName: first ? v.mainName : undefined, copyFrom: v.copyFrom === EMPTY ? null : v.copyFrom })
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {})
        toast.error(res.error ?? Object.values(res.fieldErrors ?? {})[0] ?? "Check the form.")
        return
      }
      // Closed first: an open panel keeps the keyboard, and Razorpay's window needs it.
      setOpen(false)
      const payment = res.checkout
        ? await authorisePayment(res.checkout, { description: `${getPlan(v.plan).label} · ${v.name} · ${BRANCH_TRIAL_DAYS}-day free trial`, color: current.colour, prefill: { contact: current.phone } })
        : "unavailable"
      toast.success(`${v.name} is added and open now.`, {
        description:
          payment === "done" || payment === "unconfirmed"
            ? "Next, set its address and delivery area."
            : `Its payment is not set up. Add it in Billing within ${BRANCH_TRIAL_DAYS} days to keep the branch online.`,
      })
      router.push("/settings/location")
      router.refresh()
    })

  return (
    <>
      <Button onClick={show}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Add branch</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto sm:max-w-md!">
          <SheetHeader>
            <SheetTitle>Add a branch</SheetTitle>
            <SheetDescription>Your logo, colours, opening hours and ordering rules are copied. You can change them for each branch afterwards.</SheetDescription>
          </SheetHeader>
          <FieldGroup className="px-6">
            {first ? (
              <Field data-invalid={Boolean(errors.mainName)}>
                <FieldLabel htmlFor="branch-main">Name of your current branch</FieldLabel>
                <Input id="branch-main" maxLength={40} value={v.mainName} onChange={(e) => set({ mainName: e.target.value })} />
                <FieldDescription>Like the area it is in. Customers see it when they choose a branch.</FieldDescription>
                <FieldError>{errors.mainName}</FieldError>
              </Field>
            ) : null}
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="branch-name">New branch name</FieldLabel>
              <Input id="branch-name" maxLength={40} placeholder="Velachery" value={v.name} onChange={(e) => set({ name: e.target.value })} />
              <FieldDescription>Customers see it after your business name.</FieldDescription>
              <FieldError>{errors.name}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.slug)}>
              <FieldLabel htmlFor="branch-slug">Web address</FieldLabel>
              <Input id="branch-slug" maxLength={40} autoCapitalize="none" value={slug} onChange={(e) => { setSlugEdited(true); set({ slug: e.target.value.toLowerCase() }) }} />
              <FieldDescription className="wrap-anywhere">{slug || "your-branch"}.{rootDomain}. This cannot be changed later.</FieldDescription>
              <FieldError>{errors.slug}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.city)}>
              <FieldLabel htmlFor="branch-city">City</FieldLabel>
              <Input id="branch-city" maxLength={60} value={v.city} onChange={(e) => set({ city: e.target.value })} />
              <FieldError>{errors.city}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.copyFrom)}>
              <FieldLabel>Copy {itemsWord} from</FieldLabel>
              <Select items={sources} value={v.copyFrom} onValueChange={(value) => set({ copyFrom: String(value) })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {sources.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <FieldDescription>Prices and photos are copied once. Where you count stock, the new branch starts at 0.</FieldDescription>
              <FieldError>{errors.copyFrom}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.plan)}>
              <FieldLabel>Plan for this branch</FieldLabel>
              <PlanPicker paidOnly industry={industry} plan={v.plan} cycle={v.cycle} onPlan={(plan) => { if (plan !== "free") set({ plan }) }} onCycle={(cycle) => set({ cycle })} />
              <FieldDescription>Free for {BRANCH_TRIAL_DAYS} days, then charged separately from your other branches.</FieldDescription>
              <FieldError>{errors.plan}</FieldError>
            </Field>
            {current.phone ? <p className="text-sm text-muted-foreground">Customers will call +91 {current.phone}. You can give this branch its own number later, in Business details.</p> : null}
          </FieldGroup>
          <SheetFooter>
            <Button disabled={pending || !v.name.trim()} onClick={submit}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Adding..." : "Add branch and set up payment"}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}

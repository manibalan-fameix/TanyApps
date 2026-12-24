"use client"

import { DndContext, type DragEndEvent, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react"

import { startProgress } from "@/components/app/nav-progress"
import { usePhone } from "@/components/app/phone"
import { ToggleChip } from "@/components/app/toggle-chip"
import { matchesSearch } from "@/components/data-table/data-grid-filters"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { DataTableSearch } from "@/components/data-table/data-table-search"
import { BookCourierDialog } from "@/components/restaurant/book-courier"
import { useOrderAlerts } from "@/components/restaurant/order-alerts"
import { type OrderRow, cancelQuestion, deciding, moveMessage, orderActions } from "@/components/restaurant/order-row-actions"
import { stepIcon } from "@/components/restaurant/store/order-sheet"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { setOrderStatus } from "@/lib/restaurant/admin-actions"
import { CLOSED_SHOWN, type MoveQuestionKind, agoLabel, boardColumns, canMove, columnOrders, isClosed, moveQuestion, nextStep } from "@/lib/restaurant/order-board"
import { type OrderStatus, type WorkKind, statusLabel } from "@/lib/restaurant/orders"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const ITEMS_SHOWN = 3
/** How often an open board is read again, so a move made on another device shows up. A new order shows up with its alert. */
const REFRESH_MS = 60_000
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`
const visitTimeFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })

type Move = (o: OrderRow, to: OrderStatus, cash: boolean) => void

/**
 * Orders as cards in a column per step. A card moves by dragging it, by its button, or from its "..." menu (which also works from the
 * keyboard), one step at a time as in the table, because each step can send the customer a message.
 * On a phone the columns become a row of steps with one list under it, starting at the first step that has orders waiting.
 */
export function OrdersBoard({ rows, work, loadedAt }: { rows: OrderRow[]; work: WorkKind; /** The server's clock, so the first paint matches. */ loadedAt: number }) {
  const visits = work === "visit"
  const router = useRouter()
  const [, start] = useTransition()
  const [shown, showMove] = useOptimistic(rows, (list, m: { id: string; to: OrderStatus; at: string }) => list.map((o) => (o.id === m.id ? { ...o, status: m.to, updatedAt: m.at } : o)))
  const [search, setSearch] = useState("")
  const [type, setType] = useState("all")
  const phone = usePhone()
  const [step, setStep] = useState<OrderStatus | null>(null)
  const [limit, setLimit] = useState(CLOSED_SHOWN)
  const [dragged, setDragged] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ order: OrderRow; to: OrderStatus; question: MoveQuestionKind } | null>(null)
  const now = useLiveBoard(loadedAt, dragged !== null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold, so a swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )

  const move: Move = (o, to, cash) =>
    start(async () => {
      showMove({ id: o.id, to, at: new Date().toISOString() })
      const res = await setOrderStatus(o.id, to, cash).catch(() => ({ ok: false as const, error: "Could not reach Tany. Check your connection and try again." }))
      if (res.ok) toast.success(moveMessage(o, to, work, cash))
      else toast.error(res.error)
      router.refresh()
    })
  const askOrMove = (o: OrderRow, to: OrderStatus) => {
    const question = moveQuestion(o, to)
    if (question) setAsking({ order: o, to, question })
    else move(o, to, false)
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragged(null)
    const o = shown.find((r) => r.id === active.id)
    const to = over?.id as OrderStatus | undefined
    if (!o || !to || to === o.status) return
    if (canMove(o, to)) return askOrMove(o, to)
    const following = nextStep(o)
    toast.info(following ? `${o.code} goes to ${statusLabel(following, work)} next` : `${o.code} is already ${statusLabel(o.status as OrderStatus, work).toLowerCase()}`)
  }

  const types = [...new Set(rows.map((r) => r.fulfilment))].sort()
  const matches = shown.filter((o) => (type === "all" || o.fulfilment === type) && matchesSearch([o.code, o.customer, o.phone, o.summary, o.total], search.trim()))
  const active = shown.find((o) => o.id === dragged) ?? null
  const noun = visits ? "booking" : "order"
  const open = (o: OrderRow) => {
    startProgress()
    router.push(`/orders?order=${o.id}`, { scroll: false })
  }
  const [shipping, setShipping] = useState<string | null>(null)
  const courier = (
    <BookCourierDialog orderId={shipping ?? ""} open={shipping !== null} onOpenChange={(v) => { if (!v) setShipping(null) }} />
  )

  if (phone) {
    const steps = boardColumns(shown, work)
    // Found on the loaded orders, not on the moves made since, so accepting the last new order does not change the list under the thumb.
    const at = step && steps.includes(step) ? step : (steps.find((s) => !isClosed(s) && rows.some((o) => o.status === s)) ?? steps[0])
    const list = columnOrders(matches, at)
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <DataTableSearch value={search} onChange={setSearch} placeholder={`Search ${noun}s…`} />
        <div className="app-chips -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Step">
          {steps.map((s) => (
            <ToggleChip key={s} on={s === at} count={columnOrders(matches, s).length} onClick={() => { setStep(s); setLimit(CLOSED_SHOWN) }}>
              {statusLabel(s, work)}
            </ToggleChip>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="card-surface px-4 py-14 text-center text-sm text-muted-foreground">{search ? `No ${noun}s match here.` : `No ${noun}s at this step.`}</p>
        ) : (
          <ul className="grid gap-3" data-testid="orders-list">
            {list.slice(0, limit).map((o) => (
              <li key={o.id}>
                <OrderCard phone order={o} work={work} now={now} onNext={(to) => askOrMove(o, to)} onMove={move} onOpen={() => open(o)} />
              </li>
            ))}
          </ul>
        )}
        {list.length > limit ? <Button variant="outline" onClick={() => setLimit((n) => n + CLOSED_SHOWN)}>Show more ({list.length - limit} left)</Button> : null}
        <MoveQuestion asking={asking} work={work} onClose={() => setAsking(null)} onAnswer={move} onCourier={(o) => setShipping(o.id)} />
        {courier}
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div role="toolbar" aria-label="Board tools" className="flex flex-wrap items-center gap-2">
        <DataTableSearch value={search} onChange={setSearch} placeholder={`Search ${noun}s…`} />
        {types.length > 1 ? (
          <Select value={type} onValueChange={(v) => setType(String(v))} items={{ all: "All types", ...Object.fromEntries(types.map((t) => [t, t])) }}>
            <SelectTrigger size="sm" className="border-border bg-background" aria-label="Type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}
        {search || type !== "all" ? <Button variant="ghost" size="sm" className="h-8" onClick={() => { setSearch(""); setType("all") }}>Reset</Button> : null}
      </div>

      <DndContext id="orders-board" sensors={sensors} collisionDetection={pointerWithin} onDragStart={({ active: a }) => setDragged(String(a.id))} onDragCancel={() => setDragged(null)} onDragEnd={onDragEnd}>
        <div className="-mx-1 flex gap-3 overflow-x-auto p-1 pb-3" data-testid="orders-board">
          {boardColumns(shown, work).map((status) => {
            const orders = columnOrders(matches, status)
            const visible = isClosed(status) ? orders.slice(0, CLOSED_SHOWN) : orders
            return (
              <Column key={status} status={status} work={work} count={orders.length} dragging={active}>
                {visible.map((o) => (
                  <DraggableCard key={o.id} order={o} hidden={o.id === dragged}>
                    <OrderCard order={o} work={work} now={now} onNext={(to) => askOrMove(o, to)} onMove={move} onOpen={() => open(o)} />
                  </DraggableCard>
                ))}
                {orders.length === 0 ? <li className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{search || type !== "all" ? "No matches" : `No ${noun}s here`}</li> : null}
                {orders.length > visible.length ? <li className="px-1 text-center text-xs text-muted-foreground">Latest {CLOSED_SHOWN} shown. See the rest in the table.</li> : null}
              </Column>
            )
          })}
        </div>
        <DragOverlay dropAnimation={null}>{active ? <div className="rotate-2 cursor-grabbing"><OrderCard order={active} work={work} now={now} /></div> : null}</DragOverlay>
      </DndContext>

      <MoveQuestion asking={asking} work={work} onClose={() => setAsking(null)} onAnswer={move} onCourier={(o) => setShipping(o.id)} />
      {courier}
    </div>
  )
}

/** Keeps the board current: a new order, coming back to the tab, or a minute passing reads it again. Returns the time, for "5 min ago". */
function useLiveBoard(loadedAt: number, paused: boolean): number {
  const router = useRouter()
  const newest = useOrderAlerts().recent[0]?.id
  const [now, setNow] = useState(loadedAt)
  const still = useRef(paused)
  useEffect(() => {
    still.current = paused
  }, [paused])
  useEffect(() => {
    if (newest) router.refresh()
  }, [newest, router])
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible" || still.current) return
      setNow(Date.now())
      router.refresh()
    }
    const t = setInterval(again, REFRESH_MS)
    document.addEventListener("visibilitychange", again)
    return () => {
      clearInterval(t)
      document.removeEventListener("visibilitychange", again)
    }
  }, [router])
  // A refresh brings a newer server time than the last tick.
  return Math.max(now, loadedAt)
}

function Column({ status, work, count, dragging, children }: { status: OrderStatus; work: WorkKind; count: number; dragging: OrderRow | null; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  const takes = dragging !== null && canMove(dragging, status)
  const label = statusLabel(status, work)
  return (
    <section
      ref={setNodeRef}
      aria-label={`${label}, ${count}`}
      data-status={status}
      className={cn(
        "flex max-h-[calc(100svh-14rem)] min-h-80 w-72 shrink-0 flex-col rounded-xl bg-foreground/5 ring-1 ring-transparent transition-[opacity,box-shadow,background-color]",
        dragging && !takes && dragging.status !== status && "opacity-50",
        takes && "ring-primary/40",
        takes && isOver && "bg-primary/10 ring-2 ring-primary",
      )}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2 text-sm font-medium">
        <HugeiconsIcon icon={status === "cancelled" ? Cancel01Icon : stepIcon(status, work)} strokeWidth={2} className="size-4 text-muted-foreground" />
        <h2>{label}</h2>
        <Badge variant={status === "new" && count > 0 ? "default" : "secondary"} className="ml-auto">{count}</Badge>
      </header>
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pt-1 pb-2">{children}</ul>
    </section>
  )
}

/** A card that can be picked up, unless the order is finished. */
function DraggableCard({ order: o, hidden, children }: { order: OrderRow; hidden: boolean; children: React.ReactNode }) {
  const fixed = isClosed(o.status as OrderStatus)
  const { setNodeRef, listeners } = useDraggable({ id: o.id, disabled: fixed })
  return (
    <li ref={setNodeRef} {...listeners} className={cn("shrink-0 select-none [-webkit-touch-callout:none]", !fixed && "cursor-grab", hidden && "opacity-30")}>
      {children}
    </li>
  )
}

/** One order: photos of what was ordered, who it is for, what to make, and the button for the next step. */
function OrderCard({ order: o, work, now, onNext, onMove, onOpen, phone = false }: { /** Without photos and with a bigger button, so more orders fit on the screen. */ phone?: boolean; order: OrderRow; work: WorkKind; now: number; onNext?: (to: OrderStatus) => void; onMove?: Move; onOpen?: () => void }) {
  const step = nextStep(o)
  const more = o.items.length - ITEMS_SHOWN
  return (
    <Card size="sm" className={cn("relative gap-0 py-0", !phone && "rounded-lg shadow-none")} data-testid={`order-card-${o.code}`}>
      {o.photos.length && !phone ? (
        <div className="flex h-24 gap-px bg-border">
          {o.photos.map((p, i) => (
            <div key={p.url} className="relative min-w-0 flex-1 bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.name} title={p.name} loading="lazy" draggable={false} className="size-full object-cover" />
              {i === o.photos.length - 1 && o.morePhotos > 0 ? <Badge variant="secondary" className="absolute right-1 bottom-1">+{o.morePhotos}</Badge> : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className={cn("grid gap-2 p-3", phone && "gap-2.5 p-4")}>
        <div className="flex items-center gap-2">
          {/* The link covers the card, so a tap anywhere but a button opens the order. */}
          <Link href={`/orders?order=${o.id}`} scroll={false} prefetch={false} draggable={false} className="font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring">
            {o.code}
          </Link>
          <span className="ml-auto font-semibold">{rupees(o.total)}</span>
          {onMove && onOpen ? (
            <div className={cn("relative -my-1 -mr-1.5", phone && "-my-3 -mr-2.5")}>
              <DataTableRowActions label={`Actions for ${work === "visit" ? "booking" : "order"} ${o.code}`} actions={orderActions(o, work, onOpen, (to, cash) => onMove(o, to, cash))} />
            </div>
          ) : null}
        </div>
        <p className={cn("truncate text-muted-foreground", phone && "-mt-1.5")}>{o.customer}</p>
        <ul className="grid gap-0.5">
          {o.items.slice(0, ITEMS_SHOWN).map((item, i) => <li key={i} className="line-clamp-2">{item}</li>)}
          {more > 0 ? <li className="text-xs text-muted-foreground">+{more} more</li> : null}
        </ul>
        {o.startsAt ? <p className="text-xs font-medium">{visitTimeFmt.format(new Date(o.startsAt))}</p> : null}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {work === "visit" ? null : <Badge variant="secondary">{o.fulfilment}</Badge>}
          {o.paid ? <Badge variant="live">Paid</Badge> : o.cashDue && o.status !== "cancelled" ? <Badge variant="secondary">To collect</Badge> : null}
          <span className="ml-auto">{agoLabel(o.createdAt, now)}</span>
        </div>
        {step ? (
          <Button type="button" size={phone ? "default" : "sm"} variant={o.status === "new" ? "default" : "outline"} className="relative w-full" onClick={() => onNext?.(step)}>
            <HugeiconsIcon icon={stepIcon(step, work)} strokeWidth={2} data-icon="inline-start" />
            {deciding(o) ? "Accept" : `Mark ${statusLabel(step, work).toLowerCase()}`}
          </Button>
        ) : null}
      </div>
    </Card>
  )
}

/**
 * Asked before a move that cancels an order, finishes one with cash still to collect, or sends one out without a delivery
 * partner. A shop with Shiprocket is asked how it goes: Book courier opens the order at its delivery options.
 */
function MoveQuestion({ asking, work, onClose, onAnswer, onCourier }: { asking: { order: OrderRow; to: OrderStatus; question: MoveQuestionKind } | null; work: WorkKind; onClose: () => void; onAnswer: Move; onCourier: (o: OrderRow) => void }) {
  // Kept while the dialog fades out, so its words do not vanish first.
  const [last, setLast] = useState(asking)
  if (asking && asking !== last) setLast(asking)
  const q = asking ?? last
  if (!q) return null
  const { order: o, to, question } = q
  const online = o.fulfilmentKey === "online"
  const answer = (cash: boolean) => {
    onClose()
    onAnswer(o, to, cash)
  }
  const text =
    question === "cancel"
      ? cancelQuestion(o, work)
      : question === "cash"
        ? { title: `Was ${rupees(o.total)} received for ${o.code}?`, description: online ? "Payment for this booking is still marked as due." : "This is a cash payment and is still marked as due." }
        : question === "ship"
          ? { title: `How is ${o.code} going out?`, description: "Book a courier from your Shiprocket account, or send it with your own staff. No courier or delivery partner is booked yet." }
          : { title: `Send ${o.code} with your own staff?`, description: "No delivery partner is assigned. To assign one, open the order first." }
  return (
    <AlertDialog open={asking !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{text.title}</AlertDialogTitle>
          <AlertDialogDescription>{text.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          {question === "cash" ? <AlertDialogAction variant="outline" onClick={() => answer(false)}>Not paid yet</AlertDialogAction> : null}
          {question === "ship" ? <AlertDialogAction variant="outline" onClick={() => answer(false)}>Own staff</AlertDialogAction> : null}
          {question === "ship" ? (
            <AlertDialogAction onClick={() => { onClose(); onCourier(o) }}>Book courier</AlertDialogAction>
          ) : (
            <AlertDialogAction variant={question === "cancel" ? "destructive" : "default"} onClick={() => answer(question === "cash")}>
              {question === "cancel" ? (deciding(o) ? "Decline booking" : work === "visit" ? "Cancel booking" : "Cancel order") : question === "cash" ? "Yes, complete" : "Send out"}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

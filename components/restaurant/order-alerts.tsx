"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Notification01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "@/lib/toast"

import { NewOrdersPopup } from "@/components/restaurant/new-orders-popup"
import { DEFAULT_ORDER_SOUND, type OrderSound, chime, playOrderSound, saveOrderSound, savedOrderSound } from "@/components/restaurant/order-sound"
import { type OrderAlert, fetchOrderAlerts } from "@/lib/restaurant/admin-actions"
import { fetchReturnAlerts } from "@/lib/returns/admin-actions"
import type { ReturnAlert } from "@/lib/returns/shop"
import { dateLabel, timeLabel } from "@/lib/experts/slots"
import { fetchTableAlerts } from "@/lib/tables/actions"
import { guestsLabel } from "@/lib/tables/plan"

const POLL_MS = 20_000
const MUTE_KEY = "tany-alerts-muted"
const MAX = 30

type Alerts = {
  recent: OrderAlert[]
  unseen: number
  markAllSeen: () => void
  muted: boolean
  toggleMuted: () => void
  soundOn: boolean
  enableSound: () => void
  /** What a new order sounds like on this device. */
  orderSound: OrderSound
  /** Saves the choice and plays it once. */
  chooseSound: (sound: OrderSound) => void
  connected: boolean
  /** Return conversations waiting for the shop. */
  returnsWaiting: number
  /** Checks again at once, after the shop has acted on a return. */
  returnsChanged: () => void
}
const Ctx = createContext<Alerts | null>(null)

export function useOrderAlerts(): Alerts {
  const c = useContext(Ctx)
  if (!c) throw new Error("useOrderAlerts must be used inside OrderAlertsProvider")
  return c
}

/** New orders not looked at yet, for the phone's tab bar. Zero outside the ordering products. */
export const useUnseenOrders = () => useContext(Ctx)?.unseen ?? 0

/** The count beside "Returns" in the menu. Nothing shows outside the ordering products, or when nothing waits. */
export function ReturnsWaitingBadge() {
  const waiting = useContext(Ctx)?.returnsWaiting ?? 0
  if (!waiting) return null
  return (
    <span aria-label={`${waiting} waiting`} className="ml-auto flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-2xs leading-5 font-semibold text-primary-foreground group-data-[collapsible=icon]:hidden">
      {waiting > 99 ? "99+" : waiting}
    </span>
  )
}

/**
 * Watches for new orders from any admin page: a pop-up stacking them, a sound, and an unread count on the bell. The list lives in
 * this browser session only. It is a live alert, not an archive. The Orders page has the full history.
 */
export function OrderAlertsProvider({ visits = false, children }: { /** A professional takes bookings: the voices say "order", so the chime plays instead. */ visits?: boolean; children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  /** New orders nobody has opened or dismissed yet, newest first. */
  const [waiting, setWaiting] = useState<OrderAlert[]>([])
  const primed = useRef(false)
  const [recent, setRecent] = useState<OrderAlert[]>([])
  const [unseen, setUnseen] = useState(0)
  const [muted, setMuted] = useState(false)
  const [soundOn, setSoundOn] = useState(false)
  const [connected, setConnected] = useState(true)
  const [orderSound, setOrderSound] = useState<OrderSound>(DEFAULT_ORDER_SOUND)
  const orderSoundRef = useRef<OrderSound>(DEFAULT_ORDER_SOUND)
  const audio = useRef<AudioContext | null>(null)
  const cursor = useRef<string | null>(null)
  const mutedRef = useRef(false)
  /** Return conversations with something new, one entry each. */
  const [waitingReturns, setWaitingReturns] = useState<ReturnAlert[]>([])
  const [returnsWaiting, setReturnsWaiting] = useState(0)
  const returnCursor = useRef<string | null>(null)
  const returnsPrimed = useRef(false)
  const tableCursor = useRef<string | null>(null)
  const tablesPrimed = useRef(false)
  /** False once the server says this business takes no table bookings, so it is not asked again. */
  const takesTables = useRef(true)

  const pollTables = useCallback(async () => {
    if (document.visibilityState !== "visible" || !takesTables.current) return
    try {
      const res = await fetchTableAlerts(tableCursor.current)
      takesTables.current = res.active
      if (!res.active) return
      const first = !tablesPrimed.current
      tablesPrimed.current = true
      if (res.alerts.length === 0) return
      tableCursor.current = res.alerts[0].createdAt
      if (first) return
      const [b] = res.alerts
      const at = new Date(b.startsAt)
      toast.info(res.alerts.length > 1 ? `${res.alerts.length} new table bookings` : b.waiting ? "New table booking to confirm" : "New table booking", {
        description: `${dateLabel(at)}, ${timeLabel(at)} · ${guestsLabel(b.guests)}${b.tables.length ? ` · ${b.tables.join(", ")}` : ""}`,
        action: { label: "View", onClick: () => router.push("/table-bookings") },
      })
      setUnseen((n) => n + res.alerts.length)
      if (!mutedRef.current && audio.current) chime(audio.current)
    } catch {
      // The order poll reports a lost connection; this one just tries again.
    }
  }, [router])

  const pollReturns = useCallback(async () => {
    if (document.visibilityState !== "visible") return
    try {
      const res = await fetchReturnAlerts(returnCursor.current)
      if (!res.ok) return
      setReturnsWaiting(res.waiting)
      const first = !returnsPrimed.current
      returnsPrimed.current = true
      if (res.alerts.length === 0) return
      returnCursor.current = res.alerts[0].at
      if (first) return
      setWaitingReturns((list) => [...res.alerts, ...list.filter((x) => !res.alerts.some((a) => a.id === x.id))])
      setUnseen((n) => n + res.alerts.length)
      if (!mutedRef.current && audio.current) chime(audio.current)
    } catch {
      // The order poll reports a lost connection; this one just tries again.
    }
  }, [])

  useEffect(() => {
    try {
      const m = localStorage.getItem(MUTE_KEY) === "1"
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMuted(m)
      mutedRef.current = m
      orderSoundRef.current = savedOrderSound()
      setOrderSound(orderSoundRef.current)
    } catch {
      // Storage blocked: alerts are simply not muted.
    }
  }, [])

  // Browsers keep sound off until the person has tapped the page. Rather than waiting for "Enable sound" in Notifications,
  // the first tap, click or key anywhere in the backend turns it on (and Chrome may allow it at once on a shop it knows).
  useEffect(() => {
    const unlock = () => {
      try {
        audio.current ??= new AudioContext()
        const ctx = audio.current
        void ctx.resume().then(() => {
          if (ctx.state !== "running") return
          setSoundOn(true)
          for (const ev of EVENTS) window.removeEventListener(ev, unlock, true)
        })
      } catch {
        // No Web Audio here: the pop-up still shows.
      }
    }
    const EVENTS = ["pointerdown", "keydown", "touchend"] as const
    for (const ev of EVENTS) window.addEventListener(ev, unlock, true)
    unlock()
    return () => {
      for (const ev of EVENTS) window.removeEventListener(ev, unlock, true)
    }
  }, [])

  // Orders are checked while this tab is in the background too (the browser slows the timer, not stops it), so the
  // sound still plays when the shop is looking at another tab.
  const poll = useCallback(async () => {
    try {
      const res = await fetchOrderAlerts(cursor.current)
      if (!res.ok) return setConnected(false)
      setConnected(true)
      // The first read only sets where "new" starts; older orders are not announced.
      const first = !primed.current
      primed.current = true
      if (res.alerts.length === 0) return
      cursor.current = res.alerts[0].createdAt
      if (first) return
      // A slow read can overlap the next one, so an order already stacked is not added twice.
      const add = (list: OrderAlert[]) => [...res.alerts.filter((a) => !list.some((x) => x.id === a.id)), ...list]
      setWaiting(add)
      setRecent((r) => add(r).slice(0, MAX))
      setUnseen((n) => n + res.alerts.length)
      if (!mutedRef.current && audio.current) {
        const ctx = audio.current
        void ctx.resume().then(() => playOrderSound(ctx, visits ? "chime" : orderSoundRef.current))
      }
    } catch {
      setConnected(false)
    }
  }, [visits])

  useEffect(() => {
    // The first read only sets where "new" starts. It runs from a timer so it is not a synchronous state update in the effect.
    const check = () => {
      void poll()
      void pollReturns()
      void pollTables()
    }
    const first = setTimeout(check, 0)
    const t = setInterval(check, POLL_MS)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [poll, pollReturns, pollTables])

  /** Must run from a tap: browsers keep sound off until then. */
  const playNow = useCallback((sound: OrderSound) => {
    try {
      audio.current ??= new AudioContext()
      void audio.current.resume()
      void playOrderSound(audio.current, sound)
      setSoundOn(true)
    } catch {
      toast.error("This browser blocked sound.")
    }
  }, [])

  const value = useMemo<Alerts>(
    () => ({
      recent,
      unseen,
      markAllSeen: () => setUnseen(0),
      muted,
      toggleMuted: () =>
        setMuted((m) => {
          mutedRef.current = !m
          try {
            localStorage.setItem(MUTE_KEY, !m ? "1" : "0")
          } catch {
            // Not saved; applies for this session.
          }
          return !m
        }),
      soundOn,
      enableSound: () => playNow(visits ? "chime" : orderSoundRef.current),
      orderSound,
      chooseSound: (sound) => {
        orderSoundRef.current = sound
        setOrderSound(sound)
        saveOrderSound(sound)
        playNow(sound)
      },
      connected,
      returnsWaiting,
      returnsChanged: () => void pollReturns(),
    }),
    [recent, unseen, muted, soundOn, orderSound, visits, playNow, connected, returnsWaiting, pollReturns],
  )
  // While one order is on screen the stack steps aside, and returns with the rest when it is closed.
  // An order open on its own page, or in the pop-up over the orders table (/orders?order=<id>).
  const viewingOrder = /^\/orders\/[^/]+$/.test(pathname) || (pathname === "/orders" && searchParams.has("order"))
  return (
    <Ctx.Provider value={value}>
      {children}
      <NewOrdersPopup
        orders={viewingOrder ? [] : waiting}
        // In the inbox the list itself shows what is new.
        returns={viewingOrder || pathname === "/returns" ? [] : waitingReturns}
        onOpenReturn={(id) => {
          setWaitingReturns((list) => list.filter((r) => r.id !== id))
          router.push(`/returns?id=${id}`)
        }}
        onOpen={(id) => {
          setWaiting((w) => w.filter((o) => o.id !== id))
          router.push(`/orders?order=${id}`, { scroll: false })
        }}
        onDismissAll={() => {
          setWaiting([])
          setWaitingReturns([])
        }}
      />
    </Ctx.Provider>
  )
}

/** Bell with the unread count, shown in the admin header. */
export function OrderAlertsBell() {
  const { unseen } = useOrderAlerts()
  return (
    <Link href="/notifications" aria-label={unseen ? `Notifications (${unseen} new)` : "Notifications"} className="relative inline-flex size-9 items-center justify-center rounded-4xl hover:bg-muted md:size-8">
      <HugeiconsIcon icon={Notification01Icon} strokeWidth={2} className="size-5 md:size-[17px]" />
      {unseen > 0 ? <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs leading-4 font-semibold text-primary-foreground">{unseen > 99 ? "99+" : unseen}</span> : null}
    </Link>
  )
}

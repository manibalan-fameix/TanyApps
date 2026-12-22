"use client"

import { useCallback, useEffect, useState } from "react"

import { isApple, isInstalled } from "@/components/app/install-app"
import { signOutAction } from "@/lib/auth/actions"
import { forgetThisBrowser, pushStatus, sendTestPush, turnPushOff, turnPushOn } from "@/lib/push/actions"

/**
 * New-order alerts on this phone or computer. `hidden`: not set up here, or still finding out. `install`: an iPhone only allows alerts
 * from the installed app. `blocked`: the person said no to the browser, and only they can undo that in its settings.
 */
export type PushState = "hidden" | "unsupported" | "install" | "blocked" | "off" | "on"
type Result = { ok: true } | { ok: false; error: string }

/** The shops this browser turned alerts on for, so a push address the browser replaced is saved again at the next visit. */
const WANTED = "tany-push"
const wanted = (): string[] => {
  try {
    return (localStorage.getItem(WANTED) ?? "").split(",").filter(Boolean)
  } catch {
    return []
  }
}
const setWanted = (list: string[]) => {
  try {
    if (list.length) localStorage.setItem(WANTED, list.join(","))
    else localStorage.removeItem(WANTED)
  } catch {
    // Storage blocked: alerts work, they are only not repaired by themselves.
  }
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
const currentSubscription = async () => (supported() ? ((await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null) : null)
const keysOf = (sub: PushSubscription) => {
  const { endpoint, keys } = sub.toJSON()
  return { endpoint, p256dh: keys?.p256dh, auth: keys?.auth }
}
const keyBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
const sameKey = (sub: PushSubscription, key: string) => {
  const have = sub.options.applicationServerKey
  const want = keyBytes(key)
  return !have || (have.byteLength === want.length && new Uint8Array(have).every((b, i) => b === want[i]))
}

async function subscribe(key: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register("/sw.js")
  const { pushManager } = await navigator.serviceWorker.ready
  const old = await pushManager.getSubscription()
  if (old && sameKey(old, key)) return old
  await old?.unsubscribe()
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) })
}

async function look(shopId: string): Promise<{ state: PushState; key: string }> {
  const sub = await currentSubscription().catch(() => null)
  const status = await pushStatus(sub?.endpoint ?? null)
  if (!status) return { state: "hidden", key: "" }
  const { key } = status
  if (!supported()) return { state: isApple() && !isInstalled() ? "install" : "unsupported", key }
  if (Notification.permission === "denied") return { state: "blocked", key }
  if (Notification.permission !== "granted") return { state: "off", key }
  if (status.on && sub && sameKey(sub, key)) return { state: "on", key }
  // It was on, and the browser has since replaced its address.
  if (wanted().includes(shopId) && (await turnPushOn(keysOf(await subscribe(key)))).ok) return { state: "on", key }
  return { state: "off", key }
}

/** Every switch on screen shows the same answer. */
const CHANGED = "tany-push-changed"

export function usePush(shopId: string) {
  const [{ state, key }, setFound] = useState<{ state: PushState; key: string }>({ state: "hidden", key: "" })
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(() => look(shopId).then(setFound, () => {}), [shopId])
  useEffect(() => {
    const first = setTimeout(refresh, 0)
    // Coming back from the browser's settings may have changed the permission.
    let before = supported() ? Notification.permission : null
    const back = () => {
      if (document.visibilityState !== "visible" || !supported() || Notification.permission === before) return
      before = Notification.permission
      void refresh()
    }
    window.addEventListener(CHANGED, refresh)
    document.addEventListener("visibilitychange", back)
    return () => {
      clearTimeout(first)
      window.removeEventListener(CHANGED, refresh)
      document.removeEventListener("visibilitychange", back)
    }
  }, [refresh])

  const act = async (work: () => Promise<Result>): Promise<Result> => {
    setBusy(true)
    try {
      return await work()
    } catch {
      return { ok: false, error: "This browser could not turn alerts on. Check your connection and try again." }
    } finally {
      window.dispatchEvent(new Event(CHANGED))
      setBusy(false)
    }
  }
  return {
    state,
    busy,
    /** Call it from a tap: browsers only ask for permission then. */
    turnOn: () =>
      act(async () => {
        const answer = await Notification.requestPermission()
        if (answer !== "granted") return { ok: false, error: answer === "denied" ? "Alerts are blocked for Tany in this browser." : "Choose Allow to get alerts." }
        const saved = await turnPushOn(keysOf(await subscribe(key)))
        if (saved.ok) setWanted([...new Set([...wanted(), shopId])])
        return saved
      }),
    turnOff: () =>
      act(async () => {
        setWanted(wanted().filter((id) => id !== shopId))
        const sub = await currentSubscription()
        // The address stays: other shops on this phone may still use it.
        return sub ? turnPushOff(sub.endpoint) : { ok: true }
      }),
    test: () =>
      act(async () => {
        const sub = await currentSubscription()
        return sub ? sendTestPush(keysOf(sub)) : { ok: false, error: "Turn alerts on first." }
      }),
  }
}

/** Signs out, and first stops this browser's alerts, so a shared phone never shows the next person someone else's orders. */
export async function signOutHere(): Promise<void> {
  const forget = async () => {
    const sub = await currentSubscription()
    setWanted([])
    if (!sub) return
    await Promise.allSettled([forgetThisBrowser(sub.endpoint), sub.unsubscribe()])
  }
  // Never keeps someone signed in because the connection is slow.
  await Promise.race([forget().catch(() => {}), new Promise((done) => setTimeout(done, 3_000))])
  await signOutAction()
}

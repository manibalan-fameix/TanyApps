"use client"

import { usePathname } from "next/navigation"
import { useLayoutEffect, useSyncExternalStore } from "react"

type Title = { pathname: string; title: string; info?: string }
let current: Title | null = null
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Names the open screen in the phone's app bar, with `info` behind an "i" beside it. `PageHeader` does this; a screen without one can render it itself. */
export function ScreenTitle({ title, info }: { title: string; info?: string }) {
  const pathname = usePathname()
  useLayoutEffect(() => {
    current = { pathname, title, info }
    listeners.forEach((fn) => fn())
  }, [pathname, title, info])
  return null
}

/** The title and info the open screen gave itself, or null before it has. */
export function useScreenTitle(pathname: string): Title | null {
  const t = useSyncExternalStore(subscribe, () => current, () => null)
  return t?.pathname === pathname ? t : null
}

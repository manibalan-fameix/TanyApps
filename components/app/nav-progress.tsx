"use client"

import { usePathname, useSearchParams } from "next/navigation"
import { Suspense, useEffect, useSyncExternalStore } from "react"

// Screens here load on the server with no placeholder (see orders/page.tsx), so this line is what answers a tap at once.
const GIVE_UP_MS = 12_000
let busy = false
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const set = (next: boolean) => {
  clearTimeout(timer)
  if (next) timer = setTimeout(() => set(false), GIVE_UP_MS)
  if (busy === next) return
  busy = next
  listeners.forEach((fn) => fn())
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** For moves made in code (`router.push`). Links start it by themselves. */
export const startProgress = () => set(true)

/** A thin line across the top from the moment a link is tapped until the next screen is on. */
export function NavProgress() {
  return (
    <Suspense>
      <Line />
    </Suspense>
  )
}

function Line() {
  const at = `${usePathname()}?${useSearchParams()}`
  const on = useSyncExternalStore(subscribe, () => busy, () => false)

  useEffect(() => set(false), [at])
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin) return
      if (a.pathname === location.pathname && a.search === location.search) return
      set(true)
    }
    // Capture: Next's own link handler calls preventDefault on the way up.
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [])

  if (!on) return null
  return (
    <div role="progressbar" aria-label="Loading" className="pointer-events-none fixed inset-x-0 top-0 z-[80] h-0.5 overflow-hidden pt-[var(--safe-area-inset-top)] box-content">
      <div className="nav-progress h-0.5 bg-primary" />
    </div>
  )
}

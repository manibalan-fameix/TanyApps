"use client"

import { useSyncExternalStore } from "react"

const subscribe = (fn: () => void) => {
  window.addEventListener("online", fn)
  window.addEventListener("offline", fn)
  return () => {
    window.removeEventListener("online", fn)
    window.removeEventListener("offline", fn)
  }
}

/** Says so under the top bar while there is no internet, so a save that fails is no surprise. */
export function ConnectionBar() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
  return online ? null : (
    <p role="status" className="bg-foreground px-4 py-1.5 text-center text-xs font-medium text-background">
      You are offline. New orders and changes will not load until you reconnect.
    </p>
  )
}

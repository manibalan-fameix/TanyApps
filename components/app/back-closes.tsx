"use client"

import { useEffect } from "react"

type Watcher = { onclose: (() => void) | null; destroy: () => void }

/**
 * Put inside a pop-up: on a phone, the system's back gesture or button closes it instead of leaving the screen behind it.
 * It uses the browser's CloseWatcher (Chrome on Android). Elsewhere nothing changes.
 */
export function BackCloses() {
  useEffect(() => {
    const Make = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher
    if (!Make || !window.matchMedia("(max-width: 767px)").matches || !document.querySelector("[data-backend]")) return
    const watcher = new Make()
    // Base UI closes its top-most pop-up on Escape, with all its usual rules.
    watcher.onclose = () => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
    return () => {
      watcher.onclose = null
      watcher.destroy()
    }
  }, [])
  return null
}

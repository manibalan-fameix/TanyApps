"use client"

import { Download04Icon } from "@hugeicons/core-free-icons"
import { useEffect, useState, useSyncExternalStore } from "react"

import { AppRow } from "@/components/app/app-row"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type InstallEvent = Event & { prompt: () => Promise<unknown> }
let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((fn) => fn())
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Registers the app with the browser (offline page, installing). Mounted once in the shell, so an early offer to install is kept. */
export function AppInstaller() {
  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault()
      offer = e as InstallEvent
      tell()
    }
    const done = () => {
      offer = null
      tell()
    }
    window.addEventListener("beforeinstallprompt", keep)
    window.addEventListener("appinstalled", done)
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {})
    return () => {
      window.removeEventListener("beforeinstallprompt", keep)
      window.removeEventListener("appinstalled", done)
    }
  }, [])
  return null
}

const noSubscribe = () => () => {}
export const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true
export const isApple = () => /iPhone|iPad/.test(navigator.userAgent)

/** "Install the app": the browser's own question where it has one, the steps on an iPhone, and nothing once it is installed. */
export function InstallRow() {
  const ready = useSyncExternalStore(subscribe, () => offer, () => null)
  const installed = useSyncExternalStore(noSubscribe, isInstalled, () => true)
  const apple = useSyncExternalStore(noSubscribe, isApple, () => false)
  const [steps, setSteps] = useState(false)
  if (installed || (!ready && !apple)) return null
  return (
    <>
      <AppRow icon={Download04Icon} title="Install the app" hint="Open Tany from your home screen" onClick={() => (ready ? void ready.prompt() : setSteps(true))} />
      <InstallSteps open={steps} onOpenChange={setSteps} />
    </>
  )
}

/** How to install on an iPhone, which has no button for it. */
export function InstallSteps({ open, onOpenChange, after }: { open: boolean; onOpenChange: (open: boolean) => void; /** One more step, after it is installed. */ after?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Install Tany on this iPhone</DialogTitle>
          <DialogDescription>It opens full screen from your home screen, like any other app.</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Tap the Share button in Safari.</li>
          <li>Choose “Add to Home Screen”.</li>
          <li>Tap “Add”.</li>
          {after ? <li>{after}</li> : null}
        </ol>
      </DialogContent>
    </Dialog>
  )
}

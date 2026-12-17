"use client"

import { useEffect } from "react"

import { classifySource } from "@/lib/analytics/events"
import { rememberCampaign } from "@/lib/share/attribution"

/** Counts a real visit to a campaign link (once per browser session) and remembers it for the order that may follow. */
export function CampaignBeacon({ code }: { code: string }) {
  useEffect(() => {
    const utmSource = new URLSearchParams(window.location.search).get("utm_source") ?? undefined
    const referrer = document.referrer || undefined
    rememberCampaign({ code, source: classifySource(utmSource, referrer) })
    const key = `campaign:${code}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, "1")
    } catch {
      // storage blocked: count it anyway
    }
    void fetch("/api/t/campaign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, utmSource, referrer }), keepalive: true }).catch(() => undefined)
  }, [code])
  return null
}

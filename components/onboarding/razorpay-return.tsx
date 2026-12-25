"use client"

import { useEffect } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** Same-site tabs only. It carries the outcome and nothing else. */
export const RAZORPAY_CHANNEL = "tany-razorpay"

export function RazorpayReturn({ result, title, text }: { result: string; title: string; text: string }) {
  useEffect(() => {
    const channel = new BroadcastChannel(RAZORPAY_CHANNEL)
    channel.postMessage(result)
    channel.close()
    // Browsers allow this only for a tab a page opened; otherwise the message below stays.
    if (result === "connected") window.close()
  }, [result])
  return (
    <main className="mx-auto grid min-h-svh max-w-md content-center gap-4 p-6">
      <Alert variant={result === "connected" ? "default" : "destructive"}>
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{text}</AlertDescription>
      </Alert>
      <Button type="button" variant="outline" onClick={() => window.close()}>Close this tab</Button>
    </main>
  )
}

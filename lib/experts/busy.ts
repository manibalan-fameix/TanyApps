import { busySpans, calendarAddress } from "./calendar"

/** Reads the owner's own calendar from Google, Apple or Outlook and keeps only when it is busy. */

const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 8_000

export type BusyResult = { ok: true; busy: [number, number][] } | { ok: false; error: string }

async function limitedText(res: Response): Promise<string | null> {
  if (!res.body) return ""
  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.byteLength
  }
  return new TextDecoder().decode(all)
}

/** Nothing read from the calendar is logged: its address is a secret and its text is private. */
export async function fetchBusy(address: string, from: number, to: number, get: typeof fetch = fetch): Promise<BusyResult> {
  const unreachable: BusyResult = { ok: false, error: "We could not reach that calendar. Check the address, or try again in a minute." }
  let url = address
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    // A redirect is followed by hand, so it can only ever lead to another allowed calendar service.
    for (let hop = 0; hop < 3; hop++) {
      const res = await get(url, { redirect: "manual", signal, headers: { accept: "text/calendar" } })
      if (res.status >= 300 && res.status < 400) {
        const next = calendarAddress(new URL(res.headers.get("location") ?? "", url).toString())
        if (!next.ok) return unreachable
        url = next.url
        continue
      }
      if (res.status === 404 || res.status === 403 || res.status === 401) return { ok: false, error: "That calendar address no longer works. Copy the secret address again and reconnect." }
      if (!res.ok) return unreachable
      const text = await limitedText(res)
      if (text === null) return { ok: false, error: "That calendar is too large to read. Use a calendar with fewer past events." }
      try {
        return { ok: true, busy: busySpans(text, from, to).map(([a, b]) => [a, b]) }
      } catch {
        return { ok: false, error: "That address did not return a calendar. Copy the secret address in iCal format." }
      }
    }
  } catch {
    return unreachable
  }
  return unreachable
}

import ICAL from "ical.js"

import type { Span } from "./slots"

/** Reading and writing calendar files (iCalendar, RFC 5545). Pure: no network, no database. */

const IST = 330 * 60_000
/** Stops a damaged or endless repeating event from running forever. */
const MAX_OCCURRENCES = 20_000

/** The moment a calendar time means. A time with no time zone, or a whole day, is read on an Indian clock. */
function moment(t: ICAL.Time): number {
  return t.isDate || t.zone === ICAL.Timezone.localTimezone ? Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second) - IST : t.toUnixTime() * 1000
}

/** Cancelled events, and ones marked "free", do not take up time. Nor do Tany's own bookings, should they be in this calendar too. */
function takesTime(v: ICAL.Component): boolean {
  if (String(v.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") return false
  if (String(v.getFirstPropertyValue("transp") ?? "").toUpperCase() === "TRANSPARENT") return false
  return !String(v.getFirstPropertyValue("uid") ?? "").endsWith(UID_SUFFIX)
}

/** When a calendar is busy between two moments: repeating events spread out, overlaps joined. Throws when the text is not a calendar. */
export function busySpans(text: string, from: number, to: number): Span[] {
  const root = new ICAL.Component(ICAL.parse(text) as unknown as unknown[])
  if (root.name !== "vcalendar") throw new Error("not a calendar")
  const zones = new Map<string, ICAL.Timezone>()
  for (const z of root.getAllSubcomponents("vtimezone")) {
    const zone = new ICAL.Timezone(z)
    zones.set(zone.tzid, zone)
  }
  const spans: [number, number][] = []
  const add = (start: ICAL.Time, end: ICAL.Time) => {
    const span: [number, number] = [moment(start), moment(end)]
    if (span[1] > span[0] && span[0] < to && span[1] > from) spans.push(span)
  }
  for (const v of root.getAllSubcomponents("vevent")) {
    try {
      const event = new ICAL.Event(v)
      if (!event.startDate) continue
      // A changed copy of one repeat stands on its own; the repeating event below skips the one it replaces.
      if (!event.isRecurring()) {
        if (takesTime(v)) add(event.startDate, event.endDate)
        continue
      }
      if (!takesTime(v)) continue
      const repeats = event.iterator()
      for (let n = 0, at = repeats.next(); at && n < MAX_OCCURRENCES; n++, at = repeats.next()) {
        if (moment(at) >= to) break
        const one = event.getOccurrenceDetails(at)
        if (one.item === event) add(one.startDate, one.endDate)
      }
    } catch {
      // One unreadable event never hides the rest.
    }
  }
  return joinSpans(spans)
}

/** Sorted, with touching and overlapping spans joined. */
export function joinSpans(spans: readonly Span[]): Span[] {
  const out: [number, number][] = []
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else out.push([start, end])
  }
  return out
}

const UID_SUFFIX = "@visits.tany.in"

export type CalendarEvent = {
  id: string
  start: Date
  end: Date
  title: string
  description?: string
  location?: string
  geo?: { lat: number; lng: number } | null
  url?: string
  /** False: waiting for the owner to confirm. */
  confirmed?: boolean
  cancelled?: boolean
  sequence: number
  changedAt: Date
}

/** A calendar file any calendar app can read or subscribe to. */
export function calendarFile(name: string, events: CalendarEvent[]): string {
  const root = new ICAL.Component("vcalendar")
  root.addPropertyWithValue("version", "2.0")
  root.addPropertyWithValue("prodid", "-//Tany//TanyExpert//EN")
  root.addPropertyWithValue("method", "PUBLISH")
  root.addPropertyWithValue("x-wr-calname", name)
  root.addPropertyWithValue("x-published-ttl", "PT15M")
  const utc = (d: Date) => ICAL.Time.fromJSDate(new Date(Math.floor(d.getTime() / 1000) * 1000), true)
  for (const e of events) {
    const v = new ICAL.Component("vevent")
    v.addPropertyWithValue("uid", `${e.id}${UID_SUFFIX}`)
    v.addPropertyWithValue("dtstamp", utc(e.changedAt))
    v.addPropertyWithValue("last-modified", utc(e.changedAt))
    v.addPropertyWithValue("sequence", e.sequence)
    v.addPropertyWithValue("dtstart", utc(e.start))
    v.addPropertyWithValue("dtend", utc(e.end))
    v.addPropertyWithValue("summary", e.title)
    v.addPropertyWithValue("status", e.cancelled ? "CANCELLED" : e.confirmed === false ? "TENTATIVE" : "CONFIRMED")
    if (e.description) v.addPropertyWithValue("description", e.description)
    if (e.location) v.addPropertyWithValue("location", e.location)
    if (e.geo) v.addPropertyWithValue("geo", `${e.geo.lat};${e.geo.lng}`)
    if (e.url) v.addPropertyWithValue("url", e.url)
    root.addSubcomponent(v)
  }
  return `${root.toString()}\r\n`
}

/** A link that opens Google Calendar with the event filled in. */
export function googleCalendarLink(e: Pick<CalendarEvent, "start" | "end" | "title" | "description" | "location">): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "")
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(e.end)}` })
  if (e.description) q.set("details", e.description)
  if (e.location) q.set("location", e.location)
  return `https://calendar.google.com/calendar/render?${q}`
}

/**
 * The address of a private calendar the owner pasted, checked. Only the big calendar services are allowed, over https: the server
 * fetches this address, so it must never be able to point anywhere else.
 */
export function calendarAddress(input: string): { ok: true; url: string } | { ok: false; error: string } {
  const fail = { ok: false as const, error: "Paste the secret calendar address from Google, Apple or Outlook. It usually ends in .ics." }
  let url: URL
  try {
    url = new URL(input.trim().replace(/^webcals?:/i, "https:"))
  } catch {
    return fail
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return fail
  const host = url.hostname.toLowerCase()
  if (!["calendar.google.com", "outlook.live.com", "outlook.office365.com", "outlook.office.com"].includes(host) && !/^p\d{1,3}-caldav\.icloud\.com$/.test(host) && !/^p\d{1,3}-calendars\.icloud\.com$/.test(host)) return fail
  if (host === "calendar.google.com" && !url.pathname.startsWith("/calendar/ical/"))
    return { ok: false, error: "That is the page link, not the calendar address. In Google Calendar open Settings, choose your calendar, and copy \"Secret address in iCal format\"." }
  return { ok: true, url: url.toString() }
}

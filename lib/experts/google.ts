/**
 * "Connect with Google": the owner picks a Google account and allows two things only. Tany may see when they are busy (never what the
 * events are), and may keep one calendar of its own in their account, for bookings. Server only. Nothing from Google is logged.
 */
import { createHash } from "node:crypto"

import type { CalendarEvent } from "./calendar"

export const GOOGLE_CALENDAR_CALLBACK = "/api/calendar/google/callback"
const SCOPES = ["https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.app.created"]
const API = "https://www.googleapis.com/calendar/v3"
const DAY = 86_400_000
/** Google refuses a free/busy question about too long a time, so it is asked in parts. */
const BUSY_PART = 45 * DAY

export type GoogleConfig = { clientId: string; clientSecret: string }

/** Tany's Google application, or null when it is not set up. */
export function googleCalendarConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

/** What is kept, encrypted: the long-lived token, whose account it is, and the bookings calendar Tany made there. */
export type GoogleLink = { refreshToken: string; email: string; calendarId: string; name: string }

const PREFIX = "google:"
export const packGoogle = (link: GoogleLink): string => PREFIX + JSON.stringify(link)
/** Null when the kept text is a secret calendar address instead. */
export const unpackGoogle = (kept: string): GoogleLink | null => (kept.startsWith(PREFIX) ? (JSON.parse(kept.slice(PREFIX.length)) as GoogleLink) : null)

/** `status` is Google's HTTP status, `reason` its short error code. Never holds a token. */
export class GoogleError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`Google Calendar ${status}: ${reason}`)
    this.name = "GoogleError"
  }
}

/** The owner has to connect again: they removed Tany's access, or Google ended it. */
export const accessEnded = (e: unknown) => e instanceof GoogleError && (e.reason === "invalid_grant" || e.status === 401)

async function request(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  if (res.status === 204) return {}
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (res.ok && json) return json
  const error = json?.error
  const reason = typeof error === "string" ? error : (error as { errors?: { reason?: string }[] } | undefined)?.errors?.[0]?.reason
  throw new GoogleError(res.status, String(reason ?? "request failed").slice(0, 60))
}

const token = (body: Record<string, string>) => request("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams(body) })

const api = (accessToken: string, method: string, path: string, body?: unknown) =>
  request(`${API}${path}`, { method, headers: { authorization: `Bearer ${accessToken}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })

/** Google's own page: the accounts signed in on this device, then what Tany asks for. */
export function googleAuthorizeUrl(config: GoogleConfig, input: { redirectUri: string; state: string }): string {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: ["openid", "email", ...SCOPES].join(" "),
    access_type: "offline",
    // select_account shows the list even when only one account is signed in; consent makes Google send a long-lived token every time.
    prompt: "select_account consent",
    state: input.state,
  })}`
}

export type GoogleSignIn = { ok: true; refreshToken: string; accessToken: string; email: string } | { ok: false; error: "permissions" }

export async function exchangeGoogleCode(config: GoogleConfig, input: { code: string; redirectUri: string }): Promise<GoogleSignIn> {
  const json = await token({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: "authorization_code", code: input.code, redirect_uri: input.redirectUri })
  const { access_token: accessToken, refresh_token: refreshToken, id_token: idToken } = json as Record<string, string | undefined>
  // Google lets people untick single permissions.
  const granted = String(json.scope ?? "").split(" ")
  if (SCOPES.some((s) => !granted.includes(s))) return { ok: false, error: "permissions" }
  if (!accessToken || !refreshToken) throw new GoogleError(200, "the answer was incomplete")
  let email = ""
  try {
    // Straight from Google over https, and only shown to the owner, so the signature adds nothing here.
    email = String(JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString()).email ?? "")
  } catch {}
  return { ok: true, accessToken, refreshToken, email }
}

export async function googleAccess(config: GoogleConfig, refreshToken: string): Promise<string> {
  const json = await token({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: "refresh_token", refresh_token: refreshToken })
  if (typeof json.access_token !== "string") throw new GoogleError(200, "the answer was incomplete")
  return json.access_token
}

export const revokeGoogle = (refreshToken: string) => request("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: refreshToken }) })

/** When the account's main calendar is busy. Tany's own bookings are in another calendar, so they are never counted twice. */
export async function googleBusy(accessToken: string, from: number, to: number): Promise<[number, number][]> {
  const parts: Promise<Record<string, unknown>>[] = []
  for (let at = from; at < to; at += BUSY_PART)
    parts.push(api(accessToken, "POST", "/freeBusy", { timeMin: new Date(at).toISOString(), timeMax: new Date(Math.min(to, at + BUSY_PART)).toISOString(), items: [{ id: "primary" }] }))
  return (await Promise.all(parts)).flatMap((json) => {
    const own = Object.values((json.calendars ?? {}) as Record<string, { busy?: { start: string; end: string }[]; errors?: { reason?: string }[] }>)[0]
    // An unreadable calendar must not look like a free one.
    if (!own || own.errors?.length) throw new GoogleError(200, own?.errors?.[0]?.reason ?? "no calendar")
    return (own.busy ?? []).map((b): [number, number] => [Date.parse(b.start), Date.parse(b.end)])
  })
}

export async function createBookingsCalendar(accessToken: string, name: string): Promise<string> {
  const json = await api(accessToken, "POST", "/calendars", { summary: `${name} bookings`, description: "Bookings from Tany. Change them in Tany: changes made here are not sent back.", timeZone: "Asia/Kolkata" })
  if (typeof json.id !== "string") throw new GoogleError(200, "no calendar")
  return json.id
}

export const deleteBookingsCalendar = (accessToken: string, calendarId: string) => api(accessToken, "DELETE", `/calendars/${encodeURIComponent(calendarId)}`)

/** Google's shape of an event, with a mark that changes whenever anything in it does. */
export function googleEvent(e: CalendarEvent) {
  const event = {
    id: e.id.replaceAll("-", ""),
    summary: e.title,
    description: e.description ?? "",
    location: e.location ?? "",
    start: { dateTime: e.start.toISOString() },
    end: { dateTime: e.end.toISOString() },
    status: e.confirmed === false ? "tentative" : "confirmed",
  }
  return { ...event, extendedProperties: { private: { tany: createHash("sha256").update(JSON.stringify(event)).digest("hex").slice(0, 32) } } }
}

/**
 * Makes the bookings calendar match: adds what is missing, updates what changed, removes what was cancelled. It compares with what
 * Google has now, so a change that once failed to arrive is put right the next time. Events the owner added there are left alone.
 */
export async function matchBookings(accessToken: string, calendarId: string, events: CalendarEvent[], from: number): Promise<void> {
  const path = `/calendars/${encodeURIComponent(calendarId)}/events`
  const there = new Map<string, string>()
  let page = ""
  do {
    const json = await api(accessToken, "GET", `${path}?${new URLSearchParams({ timeMin: new Date(from).toISOString(), maxResults: "2500", fields: "nextPageToken,items(id,extendedProperties/private)", ...(page ? { pageToken: page } : {}) })}`)
    for (const item of (json.items ?? []) as { id: string; extendedProperties?: { private?: { tany?: string } } }[]) {
      const mark = item.extendedProperties?.private?.tany
      if (mark) there.set(item.id, mark)
    }
    page = typeof json.nextPageToken === "string" ? json.nextPageToken : ""
  } while (page)

  const wanted = events.map(googleEvent)
  const ids = new Set(wanted.map((e) => e.id))
  const put = (e: ReturnType<typeof googleEvent>) => api(accessToken, "PUT", `${path}/${e.id}`, e)
  const work: (() => Promise<unknown>)[] = [
    ...wanted.flatMap((e) => {
      const mark = there.get(e.id)
      if (mark === e.extendedProperties.private.tany) return []
      if (mark) return [() => put(e)]
      // 409: the id was used before (deleted in Google, or moved here from an older date). Writing it again brings it back.
      return [() => api(accessToken, "POST", path, e).catch((error) => (error instanceof GoogleError && error.status === 409 ? put(e) : Promise.reject(error)))]
    }),
    ...[...there.keys()].filter((id) => !ids.has(id)).map((id) => () =>
      api(accessToken, "DELETE", `${path}/${id}`).catch((error) => (error instanceof GoogleError && (error.status === 404 || error.status === 410) ? null : Promise.reject(error)))),
  ]
  for (let i = 0; i < work.length; i += 5) await Promise.all(work.slice(i, i + 5).map((run) => run()))
}

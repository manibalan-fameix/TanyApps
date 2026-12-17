import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CalendarEvent } from "../lib/experts/calendar"
import { accessEnded, exchangeGoogleCode, googleAccess, googleAuthorizeUrl, googleBusy, googleEvent, matchBookings, packGoogle, unpackGoogle } from "../lib/experts/google"

const config = { clientId: "client", clientSecret: "secret" }
const FREE = "https://www.googleapis.com/auth/calendar.freebusy"
const OWN = "https://www.googleapis.com/auth/calendar.app.created"
const visit = (id: string, over: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, start: new Date("2026-12-20T05:00:00Z"), end: new Date("2026-12-20T07:00:00Z"), title: "Full grooming · Priya", sequence: 0, changedAt: new Date(0), ...over })
const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"

let calls: { method: string; url: string; body: unknown }[] = []
let answer: (method: string, url: string) => [number, unknown]
beforeEach(() => {
  calls = []
  answer = () => [200, {}]
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ method: init.method!, url, body: typeof init.body === "string" ? JSON.parse(init.body) : Object.fromEntries((init.body as URLSearchParams | undefined) ?? []) })
    const [status, json] = answer(init.method!, url)
    return new Response(status === 204 ? null : JSON.stringify(json), { status })
  })
})
afterEach(() => vi.unstubAllGlobals())

describe("Connect with Google", () => {
  it("opens the account list and asks for busy times and Tany's own calendar only", () => {
    const q = new URL(googleAuthorizeUrl(config, { redirectUri: "https://app.tany.in/cb", state: "s" })).searchParams
    expect(q.get("prompt")).toBe("select_account consent")
    expect(q.get("access_type")).toBe("offline")
    expect(q.get("scope")!.split(" ").sort()).toEqual([OWN, FREE, "email", "openid"].sort())
  })

  it("refuses a sign-in where a permission was unticked, and an incomplete answer", async () => {
    const id = `x.${Buffer.from(JSON.stringify({ email: "owner@example.com" })).toString("base64url")}.x`
    answer = () => [200, { access_token: "a", refresh_token: "r", id_token: id, scope: `openid ${FREE}` }]
    expect(await exchangeGoogleCode(config, { code: "c", redirectUri: "u" })).toEqual({ ok: false, error: "permissions" })
    answer = () => [200, { access_token: "a", refresh_token: "r", id_token: id, scope: `openid ${FREE} ${OWN}` }]
    expect(await exchangeGoogleCode(config, { code: "c", redirectUri: "u" })).toMatchObject({ ok: true, refreshToken: "r", email: "owner@example.com" })
    answer = () => [200, { access_token: "a", scope: `${FREE} ${OWN}` }]
    await expect(exchangeGoogleCode(config, { code: "c", redirectUri: "u" })).rejects.toThrow(/incomplete/)
  })

  it("knows when the owner removed Tany's access", async () => {
    answer = () => [400, { error: "invalid_grant" }]
    expect(accessEnded(await googleAccess(config, "r").catch((e) => e))).toBe(true)
    answer = () => [503, {}]
    expect(accessEnded(await googleAccess(config, "r").catch((e) => e))).toBe(false)
  })

  it("asks for busy times in parts, and never takes an unreadable calendar for a free one", async () => {
    answer = () => [200, { calendars: { primary: { busy: [{ start: "2026-12-20T05:00:00Z", end: "2026-12-20T06:00:00Z" }] } } }]
    expect(await googleBusy("a", 0, 100 * 86_400_000)).toHaveLength(3)
    answer = () => [200, { calendars: { primary: { errors: [{ reason: "notFound" }], busy: [] } } }]
    await expect(googleBusy("a", 0, 1000)).rejects.toThrow(/notFound/)
  })

  it("keeps a Google connection apart from a secret address", () => {
    const link = { refreshToken: "r", email: "e", calendarId: "c", name: "n" }
    expect(unpackGoogle(packGoogle(link))).toEqual(link)
    expect(unpackGoogle("https://calendar.google.com/calendar/ical/x/basic.ics")).toBeNull()
  })
})

describe("bookings in Google", () => {
  const there = (items: unknown[]) => (method: string): [number, unknown] => (method === "GET" ? [200, { items }] : method === "DELETE" ? [204, null] : [200, {}])
  const marked = (e: CalendarEvent) => ({ id: googleEvent(e).id, extendedProperties: googleEvent(e).extendedProperties })
  const writes = () => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.url.split("/events")[1]}`)

  it("adds, updates and removes only what differs, and leaves the owner's own events alone", async () => {
    answer = there([])
    await matchBookings("a", "cal", [visit(A)], 0)
    expect(writes()).toEqual(["POST "])
    calls = []
    answer = there([marked(visit(A)), marked(visit(B)), { id: "ownersown" }])
    await matchBookings("a", "cal", [visit(A)], 0)
    expect(writes()).toEqual([`DELETE /${B.replaceAll("-", "")}`])
    calls = []
    answer = there([marked(visit(A))])
    await matchBookings("a", "cal", [visit(A, { start: new Date("2026-12-20T06:00:00Z") })], 0)
    expect(writes()).toEqual([`PUT /${A.replaceAll("-", "")}`])
  })

  it("brings back a booking the owner deleted in Google", async () => {
    answer = (method) => (method === "GET" ? [200, { items: [] }] : method === "POST" ? [409, { error: { errors: [{ reason: "duplicate" }] } }] : [200, {}])
    await matchBookings("a", "cal", [visit(A)], 0)
    expect(writes()).toEqual(["POST ", `PUT /${A.replaceAll("-", "")}`])
  })

  it("uses event ids Google accepts, and marks a booking waiting for the owner as tentative", () => {
    expect(googleEvent(visit(A)).id).toMatch(/^[0-9a-v]{5,1024}$/)
    expect(googleEvent(visit(A, { confirmed: false })).status).toBe("tentative")
  })
})

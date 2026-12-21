import { describe, expect, it } from "vitest"

import { fetchBusy } from "../lib/experts/busy"
import { busySpans, calendarAddress, calendarFile, googleCalendarLink } from "../lib/experts/calendar"
import { readBookingRules, visitMinutes } from "../lib/experts/settings"
import { type SlotInput, bookableDays, isBookable, istMidnight, istMoment, slotsOn } from "../lib/experts/slots"
import { onboardSchema, toDealerValues } from "../lib/dealers/onboard"
import { nextStatuses, priceOrder, statusLabel, timelineFor, workKind } from "../lib/restaurant/orders"
import { publicServiceArea } from "../lib/restaurant/service-area"
import { dealerOrderSettings, enabledFulfilments, readOrderSettings } from "../lib/restaurant/settings"
import { quickActions } from "../components/admin/quick-actions-config"
import { compactCount, parseCount } from "../lib/restaurant/followers"
import { profileSchema, readProfile } from "../lib/restaurant/profile"
import { ADMIN_NAV, adminNav } from "../components/admin/nav-config"
import { VERTICALS, pricesIncludeGst, storeTerms, takesVisits, worksOnline } from "../lib/verticals"

const at = (date: string, time: string) => istMoment(date, time)!
// Wednesday 16 December 2026, 8 am in India.
const NOW = at("2026-12-16", "08:00")
const day = { open: "09:00", close: "18:00" }
const hours = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day }
const rules = readBookingRules({ slotMinutes: 60, travelMinutes: 30, noticeHours: 2, daysAhead: 7 })
const input = (over: Partial<SlotInput> = {}): SlotInput => ({ hours, rules, busy: [], minutes: 60, now: NOW, ...over })
const clock = (starts: number[]) => starts.map((s) => new Date(s + 330 * 60_000).toISOString().slice(11, 16))

describe("TanyExpert vertical", () => {
  it("is a professional who visits: services, no tables, no delivery, prices with GST inside", () => {
    expect(VERTICALS.experts.product).toBe("tanyexpert")
    expect(takesVisits("experts")).toBe(true)
    expect(takesVisits("retail")).toBe(false)
    expect(pricesIncludeGst("experts")).toBe(true)
    expect(storeTerms("experts", "pet_care").items).toBe("services")
    const urls = ADMIN_NAV.experts.items.map((i) => i.url)
    expect(urls).toContain("/calendar")
    for (const gone of ["/table-bookings", "/live-deliveries", "/delivery-zones"]) expect(urls).not.toContain(gone)
  })

  it("asks what kind of work in onboarding, and starts with visits only", () => {
    const base = { industry: "experts", businessType: "pet_care", displayName: "Happy Paws", slug: "happypaws", city: "Chennai", phone: "9000000105", hours: { mon: day }, primary: "#1d4ed8", accent: "#f59e0b", radius: "md", plan: "free", billingCycle: "monthly" }
    const ok = onboardSchema.parse(base)
    expect(onboardSchema.safeParse({ ...base, businessType: undefined }).success).toBe(false)
    expect(onboardSchema.safeParse({ ...base, businessType: "grocery" }).success).toBe(false)
    expect(onboardSchema.safeParse({ ...base, industry: "retail" }).success).toBe(false)
    expect(enabledFulfilments(readOrderSettings((toDealerValues(ok) as { orderSettings?: unknown }).orderSettings))).toEqual(["visit"])
  })

  it("goes on the way before the work starts", () => {
    expect(timelineFor("visit")).toEqual(["new", "confirmed", "out_for_delivery", "preparing", "completed"])
    expect(statusLabel("preparing", workKind("experts"))).toBe("In progress")
    expect(nextStatuses("confirmed", "visit")).toContain("out_for_delivery")
  })

  it("adds the visit charge, needs an address, and never adds GST on top", () => {
    const A = "11111111-1111-4111-8111-111111111111"
    const items = [{ id: A, name: "Full grooming", price: 1180, portions: [], isAvailable: true, gstRate: null }]
    const settings = readOrderSettings({ delivery: false, pickup: false, visit: true, gstPercent: 18, deliveryFee: 100 })
    const ask = { fulfilment: "visit" as const, address: "12 Main Road, Chennai", lines: [{ itemId: A, portion: null, qty: 1 }] }
    const priced = priceOrder(ask, items, settings, null, false, new Date(NOW), [], false, true)
    expect(priced.ok && priced.total).toBe(1280)
    const nowhere = priceOrder({ ...ask, address: "" }, items, settings, null, false, new Date(NOW), [], false, true)
    expect(!nowhere.ok && nowhere.error).toBe("Enter the address for the visit.")
  })

  it("never puts a professional's home on their public page", () => {
    const area = { lat: 13.041812, lng: 80.234156, address: "12 Home Street", radiusKm: 10 }
    expect(publicServiceArea(area, true)).toEqual({ lat: 13.04, lng: 80.23, address: "", radiusKm: 10 })
    expect(publicServiceArea(area, false)).toEqual(area)
  })
})

describe("influencers, who work online", () => {
  const A = "11111111-1111-4111-8111-111111111111"
  const dealer = (businessType: string) => ({ industry: "experts", businessType, orderSettings: { delivery: false, pickup: false, visit: true, deliveryFee: 100, freeDeliveryAbove: 500 } })

  it("is the only kind of professional that works online", () => {
    expect(worksOnline("experts", "influencer")).toBe(true)
    expect(worksOnline("experts", "pet_care")).toBe(false)
    expect(worksOnline("retail", "influencer")).toBe(false)
    expect(storeTerms("experts", "influencer")).toMatchObject({ visits: true, online: true })
  })

  it("takes online bookings as soon as the type is changed, and visits again when it is changed back", () => {
    expect(enabledFulfilments(dealerOrderSettings(dealer("influencer")))).toEqual(["online"])
    expect(enabledFulfilments(dealerOrderSettings(dealer("pet_care")))).toEqual(["visit"])
  })

  it("needs no address and charges nothing for travel", () => {
    const items = [{ id: A, name: "Instagram reel", price: 5000, portions: [], isAvailable: true, gstRate: null }]
    const priced = priceOrder({ fulfilment: "online", address: "", lines: [{ itemId: A, portion: null, qty: 1 }] }, items, dealerOrderSettings(dealer("influencer")), null, false, new Date(NOW), [], false, true)
    expect(priced).toMatchObject({ ok: true, deliveryFee: 0, total: 5000 })
  })

  it("is accepted or declined, then done, with nobody on the way", () => {
    expect(timelineFor("online")).toEqual(["new", "confirmed", "preparing", "completed"])
    expect(nextStatuses("new", "online")).toEqual(["confirmed", "cancelled"])
  })

  it("reads follower counts the way people write them, and never rounds them up", () => {
    expect(["48,200", "48.2K", "1.2 lakh", "3M", ""].map(parseCount)).toEqual([48200, 48200, 120000, 3000000, null])
    expect(profileSchema.safeParse({ instagramFollowers: "lots" }).success).toBe(false)
    expect([999, 48290, 1_000_000].map(compactCount)).toEqual(["999", "48.2K", "1M"])
  })

  it("takes a handle or a link for YouTube, and only YouTube", () => {
    expect(profileSchema.parse({ youtube: "@priya", instagram: "@priya.creates" })).toMatchObject({ youtube: "https://www.youtube.com/@priya", instagram: "https://www.instagram.com/priya.creates" })
    expect(profileSchema.parse({ youtube: "youtube.com/@priya" }).youtube).toBe("https://youtube.com/@priya")
    for (const bad of ["https://evil.com/youtube.com", "https://notyoutube.com/x", "javascript:alert(1)"]) expect(profileSchema.safeParse({ youtube: bad }).success, bad).toBe(false)
    expect(readProfile({ tagline: "Hi" })).toMatchObject({ tagline: "Hi", youtube: "", instagramFollowers: null })
  })

  it("has no calendar, hours or range in the dashboard", () => {
    const nav = adminNav("experts", true)
    const urls = nav.items.flatMap((i) => [i.url, ...(i.items ?? []).map((s) => s.url)])
    for (const gone of ["/calendar", "/settings/calendar", "/settings/hours", "/settings/location"]) expect(urls).not.toContain(gone)
    expect(nav.catalogueTab.href).toBe("/menu")
    expect(adminNav("experts")).toBe(ADMIN_NAV.experts)
    expect(quickActions("experts", true).flatMap((g) => g.actions.map((a) => a.href)).some((h) => /calendar|hours/.test(h))).toBe(false)
  })
})

describe("free times", () => {
  it("offers times inside working hours that also finish inside them", () => {
    expect(clock(slotsOn("2026-12-17", input()))).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"])
    expect(clock(slotsOn("2026-12-17", input({ minutes: 150 }))).at(-1)).toBe("15:00")
  })
  it("offers nothing on a closed day, or with no working hours", () => {
    expect(slotsOn("2026-12-20", input())).toEqual([])
    expect(slotsOn("2026-12-17", input({ hours: null }))).toEqual([])
  })
  it("keeps the notice today", () => {
    expect(clock(slotsOn("2026-12-16", input()))[0]).toBe("10:00")
  })
  it("leaves travel time before and after a booking", () => {
    // Booked 11:00 to 12:00, busy until 12:30 with the travel after it.
    const busy = [[at("2026-12-17", "11:00"), at("2026-12-17", "12:30")]] as const
    expect(clock(slotsOn("2026-12-17", input({ busy })))).toEqual(["09:00", "13:00", "14:00", "15:00", "16:00", "17:00"])
  })
  it("stops after the days it opens ahead, and skips closed days", () => {
    const dates = bookableDays(input()).map((d) => d.date)
    expect(dates[0]).toBe("2026-12-16")
    expect(dates.at(-1)).toBe("2026-12-23")
    expect(dates).not.toContain("2026-12-20")
  })
  it("accepts only a start it would offer", () => {
    expect(isBookable(at("2026-12-17", "10:00"), input())).toBe(true)
    expect(isBookable(at("2026-12-17", "10:07"), input())).toBe(false)
    expect(isBookable(at("2026-12-15", "10:00"), input())).toBe(false)
    expect(isBookable(at("2027-01-15", "10:00"), input())).toBe(false)
  })
  it("offers late times after midnight for a day that runs past it", () => {
    const night = input({ hours: { thu: { open: "20:00", close: "02:00" } } })
    expect(isBookable(at("2026-12-18", "00:00"), night)).toBe(true)
    expect(isBookable(at("2026-12-18", "02:00"), night)).toBe(false)
  })
  it("rejects dates that do not exist", () => {
    expect(istMoment("2026-02-30", "10:00")).toBeNull()
    expect(istMoment("2026-12-17", "24:00")).toBeNull()
  })
  it("adds up the time of every service chosen", () => {
    expect(visitMinutes([{ itemId: "a", qty: 2 }, { itemId: "b", qty: 1 }], new Map([["a", 45]]))).toBe(150) // an hour when not set
  })
})

const ics = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//t//t//EN", "BEGIN:VTIMEZONE", "TZID:Asia/Kolkata", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0530", "TZOFFSETTO:+0530", "TZNAME:IST", "END:STANDARD", "END:VTIMEZONE", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e.trim().split(/\n\s*/), "END:VEVENT"]), "END:VCALENDAR"].join("\r\n")
const from = istMidnight("2026-12-14")
const to = istMidnight("2027-01-14")
const read = (spans: readonly (readonly [number, number])[]) => spans.map(([a, b]) => [new Date(a + 330 * 60_000).toISOString().slice(5, 16), new Date(b + 330 * 60_000).toISOString().slice(5, 16)])

describe("reading the owner's own calendar", () => {
  it("reads Indian, UTC, floating and whole-day times", () => {
    const text = ics(
      "UID:1\nDTSTART;TZID=Asia/Kolkata:20261217T100000\nDTEND;TZID=Asia/Kolkata:20261217T110000",
      "UID:2\nDTSTART:20261217T083000Z\nDTEND:20261217T093000Z",
      "UID:3\nDTSTART:20261217T170000\nDURATION:PT30M",
      "UID:4\nDTSTART;VALUE=DATE:20261219\nDTEND;VALUE=DATE:20261220",
    )
    expect(read(busySpans(text, from, to))).toEqual([["12-17T10:00", "12-17T11:00"], ["12-17T14:00", "12-17T15:00"], ["12-17T17:00", "12-17T17:30"], ["12-19T00:00", "12-20T00:00"]])
  })
  it("spreads out a repeating event, without skipped days and with a moved one where it moved", () => {
    const text = ics(
      "UID:5\nDTSTART;TZID=Asia/Kolkata:20261201T090000\nDTEND;TZID=Asia/Kolkata:20261201T100000\nRRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270105T235959Z\nEXDATE;TZID=Asia/Kolkata:20261229T090000",
      "UID:5\nRECURRENCE-ID;TZID=Asia/Kolkata:20261222T090000\nDTSTART;TZID=Asia/Kolkata:20261223T150000\nDTEND;TZID=Asia/Kolkata:20261223T160000",
    )
    expect(read(busySpans(text, from, to))).toEqual([["12-15T09:00", "12-15T10:00"], ["12-23T15:00", "12-23T16:00"], ["01-05T09:00", "01-05T10:00"]])
  })
  it("ignores cancelled events, events marked free, and Tany's own bookings", () => {
    const when = "\nDTSTART:20261217T083000Z\nDTEND:20261217T093000Z"
    expect(busySpans(ics(`UID:6${when}\nSTATUS:CANCELLED`, `UID:7${when}\nTRANSP:TRANSPARENT`, `UID:8@visits.tany.in${when}`), from, to)).toEqual([])
  })
  it("refuses text that is not a calendar", () => {
    expect(() => busySpans("<html></html>", from, to)).toThrow()
  })
})

describe("the owner's calendar address", () => {
  const good = "https://calendar.google.com/calendar/ical/someone%40gmail.com/private-abc/basic.ics"
  it("allows only the big calendar services over https", () => {
    expect(calendarAddress(good)).toEqual({ ok: true, url: good })
    expect(calendarAddress("webcal://p12-caldav.icloud.com/published/2/abc").ok).toBe(true)
    for (const bad of ["http://calendar.google.com/calendar/ical/a/b/basic.ics", "https://evil.com/a.ics", "https://calendar.google.com.evil.com/calendar/ical/a.ics", "https://calendar.google.com:8443/calendar/ical/a.ics", "https://u:p@calendar.google.com/calendar/ical/a.ics", "https://169.254.169.254/", "file:///etc/passwd", "hello", "https://calendar.google.com/calendar/embed?src=a"]) expect(calendarAddress(bad).ok, bad).toBe(false)
  })
  it("never follows a redirect to anywhere else", async () => {
    const asked: string[] = []
    const get = (async (u: string) => {
      asked.push(u)
      return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } })
    }) as unknown as typeof fetch
    expect((await fetchBusy(good, from, to, get)).ok).toBe(false)
    expect(asked).toEqual([good])
  })
  it("keeps only the busy times, and explains a dead or wrong address", async () => {
    const answer = (body: string, status = 200) => (async () => new Response(body, { status })) as unknown as typeof fetch
    expect(await fetchBusy(good, from, to, answer(ics("UID:9\nSUMMARY:Doctor\nDTSTART:20261217T083000Z\nDTEND:20261217T093000Z")))).toEqual({ ok: true, busy: [[at("2026-12-17", "14:00"), at("2026-12-17", "15:00")]] })
    for (const r of [await fetchBusy(good, from, to, answer("", 404)), await fetchBusy(good, from, to, answer("<html>"))]) expect(r.ok).toBe(false)
  })
})

describe("calendar links we give out", () => {
  const event = { id: "abc", start: new Date(at("2026-12-17", "10:00")), end: new Date(at("2026-12-17", "11:00")), title: "Full grooming, bath; Anu", description: "Line one\nLine two", location: "12, Main Road", geo: { lat: 13.04, lng: 80.23 }, sequence: 2, changedAt: new Date(NOW) }
  it("writes a calendar file that reads back the same", () => {
    const text = calendarFile("Happy Paws", [event])
    expect(text).toContain("\r\nDTSTART:20261217T043000Z\r\n")
    expect(text).toContain("SUMMARY:Full grooming\\, bath\\; Anu")
    expect(text).toContain("DESCRIPTION:Line one\\nLine two")
    expect(text).toMatch(/\r\nGEO:13\.04;80\.23\r\n/)
    expect(text).toContain("SEQUENCE:2")
    expect(calendarFile("Happy Paws", [{ ...event, cancelled: true }])).toContain("STATUS:CANCELLED")
    // Our own bookings never block themselves when the feed sits in the calendar we read.
    expect(busySpans(text, from, to)).toEqual([])
  })
  it("cannot be broken out of by a customer's text", () => {
    const text = calendarFile("x", [{ ...event, title: "a\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:fake" }])
    expect(text.match(/^BEGIN:VEVENT/gm)).toHaveLength(1)
  })
  it("fills in Google Calendar", () => {
    expect(googleCalendarLink(event)).toContain("dates=20261217T043000Z%2F20261217T053000Z")
  })
})

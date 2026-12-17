import type { BusinessHours, DayKey } from "../hours"
import type { BookingRules } from "./settings"

/** Which start times a customer can pick. Pure: the same answer for the page that shows them and the server that checks one. */

const MINUTE = 60_000
const DAY = 86_400_000
/** India has no daylight saving, so a fixed offset is exact. */
const IST = 330 * MINUTE
const WEEKDAYS: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]

/** Time something takes up, in epoch milliseconds. The end is not included. */
export type Span = readonly [start: number, end: number]
export type DaySlots = { /** YYYY-MM-DD, India time. */ date: string; starts: number[] }

/** The day in India a moment falls on, as YYYY-MM-DD. */
export const istDate = (at: number): string => new Date(at + IST).toISOString().slice(0, 10)
/** The time in India as HH:mm, for a time box. */
export const istClock = (at: number): string => new Date(at + IST).toISOString().slice(11, 16)
/** The first moment of a YYYY-MM-DD day in India. */
export const istMidnight = (date: string): number => Date.parse(`${date}T00:00:00Z`) - IST
/** A moment from a date and time as an Indian clock reads them, or null when they are not real. */
export function istMoment(date: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const at = Date.parse(`${date}T${time}:00+05:30`)
  return Number.isNaN(at) || istDate(at) !== date ? null : at
}

const clockMs = (t: string) => {
  const [h, m] = t.split(":").map(Number)
  return (h * 60 + m) * MINUTE
}

export type SlotInput = { hours: BusinessHours | null | undefined; rules: BookingRules; busy: readonly Span[]; /** How long the visit takes, without the travel gap. */ minutes: number; now: number }

/** The free start times on one day. The visit must end by closing time; the travel gap after it may run past. */
export function slotsOn(date: string, { hours, rules, busy, minutes, now }: SlotInput): number[] {
  const midnight = istMidnight(date)
  const day = hours?.[WEEKDAYS[new Date(midnight + IST).getUTCDay()]]
  if (!day || minutes <= 0) return []
  const open = midnight + clockMs(day.open)
  let close = midnight + clockMs(day.close)
  if (close <= open) close += DAY // the day runs past midnight
  const earliest = now + rules.noticeHours * 60 * MINUTE
  const length = minutes * MINUTE
  const gap = rules.travelMinutes * MINUTE
  const out: number[] = []
  for (let start = open; start + length <= close; start += rules.slotMinutes * MINUTE) {
    if (start < earliest) continue
    if (busy.some(([from, to]) => from < start + length + gap && to > start)) continue
    out.push(start)
  }
  return out
}

/** Every day a customer can book, today included, with its free start times. Days without any are left out. */
export function bookableDays(input: SlotInput): DaySlots[] {
  const out: DaySlots[] = []
  const today = istMidnight(istDate(input.now))
  for (let i = 0; i <= input.rules.daysAhead; i++) {
    const date = istDate(today + i * DAY)
    const starts = slotsOn(date, input)
    if (starts.length) out.push({ date, starts })
  }
  return out
}

/** Whether this exact start time is one a customer may book now. */
export function isBookable(start: number, input: SlotInput): boolean {
  const today = istMidnight(istDate(input.now))
  // A day that runs past midnight offers its late times under the day it opened on.
  return [start, start - DAY].some((at) => {
    const date = istDate(at)
    const ahead = (istMidnight(date) - today) / DAY
    return ahead >= 0 && ahead <= input.rules.daysAhead && slotsOn(date, input).includes(start)
  })
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options })
const TIME = fmt({ hour: "numeric", minute: "2-digit", hour12: true })
const DATE = fmt({ weekday: "short", day: "numeric", month: "short" })

/** "9:30 am". */
export const timeLabel = (at: number | Date) => TIME.format(at)
/** "Sat, 20 Dec". */
export const dateLabel = (at: number | Date) => DATE.format(at)
/** "Sat, 20 Dec, 9:30 am to 11:00 am". */
export const visitLabel = (start: Date, end: Date) => `${dateLabel(start)}, ${timeLabel(start)} to ${timeLabel(end)}`

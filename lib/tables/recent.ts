const KEY = "tany-table-bookings"

export type RecentTable = { code: string; start: number }

/** Table bookings made in this browser that are still to come, soonest first, so a guest who is not signed in finds their ticket again. */
export function readRecentTables(now = Date.now()): RecentTable[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    if (!Array.isArray(raw)) return []
    return raw
      .filter((r): r is RecentTable => typeof r?.code === "string" && /^[A-Z0-9]{6}$/.test(r.code) && typeof r.start === "number" && r.start > now - 3 * 3_600_000)
      .sort((a, b) => a.start - b.start)
      .slice(0, 5)
  } catch {
    return []
  }
}

function write(list: RecentTable[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage blocked: the ticket link still works.
  }
}
export const rememberTable = (booking: RecentTable) => write([booking, ...readRecentTables().filter((r) => r.code !== booking.code)])
export const forgetTable = (code: string) => write(readRecentTables().filter((r) => r.code !== code))

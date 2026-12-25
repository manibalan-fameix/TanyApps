/** One branch's sales on one day in India ("2026-12-19"). Days without orders are absent. */
export type BranchDay = { dealerId: string; day: string; orders: number; revenue: number }

export type BranchTotal = {
  id: string
  name: string
  orders: number
  revenue: number
  average: number
  /** Part of all branches' revenue, in percent. */
  share: number
  /** Against the same number of days before, in percent. Null when there were no sales to compare with. */
  change: number | null
}

const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null)

/** Adds the branches up: each one's totals (highest revenue first), all of them together, and one row per day with a column per branch. */
export function combineBranchSales(branches: { id: string; name: string }[], rows: BranchDay[], previous: ReadonlyMap<string, number>, days: string[]) {
  const all = { orders: 0, revenue: 0 }
  const sums = new Map(branches.map((b) => [b.id, { orders: 0, revenue: 0 }]))
  // Charts read columns by a plain key, so branches are b0, b1... there.
  const key = new Map(branches.map((b, i) => [b.id, `b${i}`]))
  const daily = new Map(days.map((d) => [d, { date: d, ...Object.fromEntries([...key.values()].map((k) => [k, 0])) } as Record<string, string | number>]))
  for (const r of rows) {
    const s = sums.get(r.dealerId)
    if (!s) continue
    s.orders += r.orders
    s.revenue += r.revenue
    all.orders += r.orders
    all.revenue += r.revenue
    const point = daily.get(r.day)
    if (point) point[key.get(r.dealerId)!] = r.revenue
  }
  const totals: BranchTotal[] = branches
    .map((b) => {
      const s = sums.get(b.id)!
      return {
        ...b, ...s,
        average: s.orders ? Math.round(s.revenue / s.orders) : 0,
        share: all.revenue ? Math.round((s.revenue / all.revenue) * 100) : 0,
        change: change(s.revenue, previous.get(b.id) ?? 0),
      }
    })
    .sort((a, b) => b.revenue - a.revenue)
  const before = branches.reduce((n, b) => n + (previous.get(b.id) ?? 0), 0)
  return {
    totals,
    all: { ...all, average: all.orders ? Math.round(all.revenue / all.orders) : 0, change: change(all.revenue, before) },
    daily: [...daily.values()],
    series: branches.map((b) => ({ key: key.get(b.id)!, name: b.name })),
  }
}

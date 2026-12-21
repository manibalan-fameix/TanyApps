import { SegmentLink, Segments } from "@/components/admin/segments"

export const RANGES = [7, 30, 90] as const

export function parseRange(value: string | undefined): (typeof RANGES)[number] {
  const n = Number(value)
  return (RANGES as readonly number[]).includes(n) ? (n as (typeof RANGES)[number]) : 30
}

/** The 7 / 30 / 90 days switch on every report. */
export function RangeSwitch({ path, days, ranges = RANGES }: { path: string; days: number; ranges?: readonly number[] }) {
  return (
    <Segments label="Time range">
      {ranges.map((r) => (
        <SegmentLink key={r} active={r === days} href={`${path}?days=${r}`}>
          {r} days
        </SegmentLink>
      ))}
    </Segments>
  )
}

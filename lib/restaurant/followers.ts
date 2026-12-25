// An influencer's follower counts, as people write and read them. No imports, so the shop page stays light.

const UNITS: Record<string, number> = { k: 1e3, m: 1e6, l: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 }

/** How many followers, the way people write it: "48,200", "48.2K", "1.2 lakh", "3M". Empty is null; anything else is NaN, which is refused. */
export function parseCount(v: string): number | null {
  const text = v.trim().toLowerCase().replace(/,/g, "").replace(/\+$/, "")
  if (text === "") return null
  const m = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/.exec(text)
  const unit = m ? (m[2] === "" ? 1 : UNITS[m[2]]) : undefined
  return m && unit ? Math.round(Number(m[1]) * unit) : Number.NaN
}

/** 48200 as "48.2K". Rounded down, so a page never claims more followers than were typed. */
export const compactCount = (n: number): string => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1, roundingMode: "floor" } as Intl.NumberFormatOptions).format(n)

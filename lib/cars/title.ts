/** Buyer-facing car title: "<year> <make> <model> <variant>", dropping whichever half is missing. */
export const titleOf = (year: number | null, v: { make: string; model: string; variant: string } | null) =>
  [year, v && `${v.make} ${v.model} ${v.variant}`].filter(Boolean).join(" ")

/** Sidebar label for a recent car: "<year> <plate prefix>". Drafts may have neither yet, so never print "null": use the fallback. */
export const recentCarLabel = (year: number | null, regPrefix: string | null, fallback: string) =>
  [year, regPrefix?.toUpperCase()].filter(Boolean).join(" ") || fallback

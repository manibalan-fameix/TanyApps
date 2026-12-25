import type { ErpDesktopSettings } from "../db/schema/erp"

/** Which godowns online stock comes from; an empty list means the total of every godown. */
export function stockGodownsInEffect(desktop: ErpDesktopSettings | undefined): string[] {
  const chosen = (desktop?.stockGodowns ?? []).filter(Boolean)
  if (chosen.length) return chosen
  return desktop?.godown ? [desktop.godown] : []
}

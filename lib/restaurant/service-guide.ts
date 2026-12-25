import type { ServiceGuide } from "../db/schema/menu.ts"
import type { MenuItemDraft } from "./menu.ts"

/** The lists are typed one per line; the rest is kept as rows. `id` keeps a row's inputs steady when another is removed. */
export type GuideDraft = {
  covered: string
  notCovered: string
  needs: string
  equipment: { id: string; name: string; photo: string }[]
  results: { id: string; before: string; after: string }[]
  work: string[]
  reels: { id: string; video: string; poster: string; link: string }[]
}

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean)
/** A key for a row added in the form. */
export const newRowId = () => crypto.randomUUID()

/** What was saved, as the form edits it. */
export function guideDraft(saved: MenuItemDraft["guide"]): GuideDraft {
  return {
    covered: (saved?.covered ?? []).join("\n"),
    notCovered: (saved?.notCovered ?? []).join("\n"),
    needs: (saved?.needs ?? []).join("\n"),
    equipment: (saved?.equipment ?? []).map((e, i) => ({ id: `saved-${i}`, name: e.name, photo: e.photo ?? "" })),
    results: (saved?.results ?? []).map((r, i) => ({ id: `saved-${i}`, ...r })),
    work: saved?.work ?? [],
    reels: (saved?.reels ?? []).map((r, i) => ({ id: `saved-${i}`, video: r.video, poster: r.poster ?? "", link: r.link ?? "" })),
  }
}

/** What is sent to the server. Rows left completely empty are dropped. */
export function guideFrom(d: GuideDraft): ServiceGuide {
  return {
    covered: lines(d.covered),
    notCovered: lines(d.notCovered),
    needs: lines(d.needs),
    equipment: d.equipment.filter((e) => e.name.trim() || e.photo).map(({ name, photo }) => ({ name, photo })),
    results: d.results.filter((r) => r.before || r.after).map(({ before, after }) => ({ before, after })),
    work: d.work,
    reels: d.reels.filter((r) => r.video).map(({ video, poster, link }) => ({ video, poster, link: link.trim() })),
  }
}

/** Another service whose details page can be copied. */
export type GuideSource = { id: string; name: string; guide: ServiceGuide }

/** The services with something to copy, without the one being edited. Before and after photos, past work and reels belong to one service, so they do not count. */
export function guideSources(services: { id: string; name: string; guide?: ServiceGuide }[], except?: string): GuideSource[] {
  return services.flatMap(({ id, name, guide }) => (guide && id !== except && (guide.covered.length || guide.notCovered.length || guide.needs.length || guide.equipment.length) ? [{ id, name, guide }] : []))
}

/**
 * Copies another service's lists and equipment into the sections that are still empty. What the owner already typed is never
 * replaced. `copied` is how many sections were filled.
 */
export function copyGuide(into: GuideDraft, from: ServiceGuide): { draft: GuideDraft; copied: number } {
  const source = guideDraft(from)
  const draft = { ...into }
  let copied = 0
  for (const key of ["covered", "notCovered", "needs"] as const) {
    if (draft[key].trim() || !source[key]) continue
    draft[key] = source[key]
    copied++
  }
  if (source.equipment.length && !draft.equipment.some((e) => e.name.trim() || e.photo)) {
    draft.equipment = source.equipment.map((e) => ({ ...e, id: newRowId() }))
    copied++
  }
  return { draft, copied }
}

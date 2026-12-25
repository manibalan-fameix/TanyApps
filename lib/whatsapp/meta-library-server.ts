/**
 * Loads Meta's template library for the Templates screen. With a connected number it asks Meta (kept for a few hours, since the
 * library is the same for everyone); otherwise, or when Meta cannot be reached, it shows the copy saved in
 * meta-library-snapshot.json (Tany's eight template languages, taken from the same call).
 */
import { safeErrorMessage } from "../core/safe-error"
import { tryDecrypt } from "../crypto"
import { getAccount } from "./connect"
import { fetchTemplateLibrary } from "./meta"
import { type MetaLibraryTemplate, parseLibraryTemplate } from "./meta-library"
import snapshot from "./meta-library-snapshot.json"

const KEEP_MS = 6 * 60 * 60_000
const cache = new Map<string, { at: number; items: MetaLibraryTemplate[] }>()

const parseAll = (raw: unknown[]) => raw.map(parseLibraryTemplate).filter((t): t is MetaLibraryTemplate => t !== null)

export const SNAPSHOT_DATE = snapshot.fetchedAt

function saved(language: string): MetaLibraryTemplate[] {
  return parseAll((snapshot.templates as { language?: string }[]).filter((t) => t.language === language))
}

export type LibraryLoad = { items: MetaLibraryTemplate[]; live: boolean }

/** The library in one language. `live` says whether it came from Meta just now (or within a few hours) or from the saved copy. */
export async function loadLibrary(dealerId: string, language: string, now = Date.now()): Promise<LibraryLoad> {
  const hit = cache.get(language)
  if (hit && now - hit.at < KEEP_MS) return { items: hit.items, live: true }
  const account = await getAccount(dealerId)
  const token = account && account.status !== "disconnected" && account.tokenEnc ? tryDecrypt(account.tokenEnc, dealerId) : null
  if (token) {
    try {
      const items = parseAll(await fetchTemplateLibrary(token, language))
      if (items.length) {
        cache.set(language, { at: now, items })
        return { items, live: true }
      }
    } catch (error) {
      console.warn(`whatsapp template library not loaded: ${safeErrorMessage(error)}`)
    }
  }
  return { items: hit?.items ?? saved(language), live: false }
}

/** One library template by its name and language, as Meta has it now when that can be read. */
export async function findLibraryTemplate(dealerId: string, name: string, language: string): Promise<MetaLibraryTemplate | null> {
  return (await loadLibrary(dealerId, language)).items.find((t) => t.name === name) ?? null
}

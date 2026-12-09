/** Postgres "undefined table": the campaign tables are not in this database yet (migration not applied). */
export function isMissingTable(error: unknown): boolean {
  for (let e = error as { code?: unknown; cause?: unknown } | undefined, depth = 0; e && depth < 5; e = e.cause as typeof e, depth++) {
    if (e.code === "42P01") return true
  }
  return false
}

/**
 * Where an owner gets Tany Connect. Windows 10 and 11 get the Microsoft Store listing (signed by Microsoft, so Smart App Control and
 * SmartScreen let it in) once TANY_CONNECT_STORE_URL is set; Windows 7 and 8, which have no Store, get the installer
 * (TANY_CONNECT_DOWNLOAD_URL). An owner on a phone or a Mac sees both, to pass on to the shop computer.
 */
export type ConnectDownloads = {
  /** The direct installer: https only, except a link on this computer while developing. */
  installer: string | null
  /** The Microsoft Store listing, https://apps.microsoft.com/... only. */
  store: string | null
  /** The browser's Windows: "new" (10 or 11), "old" (7, 8, 8.1) or "other" (not Windows, or unknown). */
  windows: "new" | "old" | "other"
}

type Env = { TANY_CONNECT_DOWNLOAD_URL?: string; TANY_CONNECT_STORE_URL?: string; NODE_ENV?: string }

export function connectDownloads(env: Env, userAgent: string | null): ConnectDownloads {
  return { installer: installerUrl(env), store: storeUrl(env.TANY_CONNECT_STORE_URL), windows: windowsKind(userAgent) }
}

function installerUrl(env: Env): string | null {
  const url = env.TANY_CONNECT_DOWNLOAD_URL
  if (!url) return null
  if (url.startsWith("https://")) return url
  if (env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) return url
  return null
}

function storeUrl(url: string | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === "https:" && u.hostname === "apps.microsoft.com" ? u.toString() : null
  } catch {
    return null
  }
}

/** Browsers still say "Windows NT 10.0" on Windows 11. Windows 7 is NT 6.1, 8 is 6.2, 8.1 is 6.3. */
export function windowsKind(userAgent: string | null): ConnectDownloads["windows"] {
  const nt = /Windows NT (\d+)\.(\d+)/.exec(userAgent ?? "")
  if (!nt) return "other"
  return Number(nt[1]) >= 10 ? "new" : "old"
}

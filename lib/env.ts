/** Root domain without protocol, may include a port in dev (e.g. "localhost:3000"). */
export function getRootDomain(): string | undefined {
  return process.env.ROOT_DOMAIN?.trim() || undefined
}

/**
 * A developer's machine: localhost, or any root with a port (e.g. "dev.tany.in:3000", a tany.in name pointed at 127.0.0.1 so
 * Razorpay accepts test payments from a registered domain). Real deployments never put a port in ROOT_DOMAIN.
 */
export function isLocalRoot(root: string): boolean {
  return root.startsWith("localhost") || root.includes(".localhost") || /:\d+$/.test(root)
}

/**
 * http on a developer's machine, https everywhere else. LOCAL_HTTPS=1 makes a developer's machine https too, for
 * `pnpm dev:https`: Meta's sign-in window (WhatsApp Embedded Signup) refuses plain http once the Meta app is live.
 */
export function protocolFor(root: string) {
  return isLocalRoot(root) && process.env.LOCAL_HTTPS !== "1" ? "http" : "https"
}

export function tenantUrl(slug: string, path = "/"): string {
  const root = getRootDomain() ?? "localhost:3000"
  return `${protocolFor(root)}://${slug}.${root}${path}`
}

/**
 * Links meant for someone else's phone (rider and guest messages). They use SHARE_ROOT_DOMAIN when set, so an admin
 * running locally can still send the live Cloudflare address (e.g. SHARE_ROOT_DOMAIN=tany.in) instead of localhost.
 */
export function shareUrl(slug: string, path = "/"): string {
  const root = process.env.SHARE_ROOT_DOMAIN?.trim() || getRootDomain() || "localhost:3000"
  return `${protocolFor(root)}://${slug}.${root}${path}`
}

/** Where a business's own domain is reached: https, except on a developer's machine, where it is http on the dev server's port. */
export function customDomainOrigin(hostname: string): string {
  const root = getRootDomain() ?? ""
  if (protocolFor(root) === "https") return `https://${hostname}`
  return `http://${hostname}${/:\d+$/.exec(root)?.[0] ?? ""}`
}

export function adminUrl(path = "/"): string {
  const root = getRootDomain() ?? "localhost:3000"
  return `${protocolFor(root)}://app.${root}${path}`
}

/**
 * The domain shown to owners as the end of their web address ("anna.tany.in"). It is ROOT_DOMAIN, except on a developer's machine
 * (localhost), where the real product domain is shown instead so screenshots and previews read correctly.
 */
export function publicRootDomain(): string {
  const root = getRootDomain()
  return !root || isLocalRoot(root) ? "tany.in" : root
}

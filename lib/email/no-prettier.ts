/**
 * Stands in for prettier inside the app. @react-email/render imports prettier only for its optional `pretty` HTML formatting,
 * which Tany never uses, but the bundler would otherwise pack all of prettier (about 4.8 MB) into the Cloudflare Worker and push
 * it past Cloudflare's size limits. Wired in next.config.ts (turbopack.resolveAlias). If `pretty: true` is ever passed, the HTML
 * simply comes back unformatted.
 */
export async function format(source: string): Promise<string> {
  return source
}
const plugin = {}
export default plugin

import { neon } from "@neondatabase/serverless"
import { Pool } from "pg"

/**
 * Read-only connection to the WhatsApp team's own database (WHATSAPP_DATABASE_URL), kept apart from Tany's. Reads run inside a
 * read-only transaction. Only lib/super/whatsapp-totals.ts may use it (enforced in tests/whatsapp-products.test.ts).
 */
export type TeamRow = Record<string, unknown>

const globalForTeamDb = globalThis as unknown as { __waTeamPool?: Pool }

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname
  } catch {
    return ""
  }
}

/** "sample" is a database on this computer: the screens say so, to keep made-up rows from being mistaken for real ones. */
export function teamDbSource(): "none" | "sample" | "connected" {
  const url = process.env.WHATSAPP_DATABASE_URL
  if (!url) return "none"
  return ["localhost", "127.0.0.1"].includes(hostOf(url)) ? "sample" : "connected"
}

export async function readTeam(text: string, params: unknown[] = []): Promise<TeamRow[]> {
  const url = process.env.WHATSAPP_DATABASE_URL
  if (!url) throw new Error("WHATSAPP_DATABASE_URL is not set")
  // Neon over HTTP: a socket opened in one request cannot be reused by another on Cloudflare Workers.
  if (hostOf(url).endsWith(".neon.tech")) {
    const sql = neon(url)
    const [rows] = await sql.transaction([sql.query(text, params)], { readOnly: true })
    return rows as TeamRow[]
  }
  const pool = (globalForTeamDb.__waTeamPool ??= new Pool({ connectionString: url, max: 3 }).on("error", () => {}))
  const client = await pool.connect()
  try {
    await client.query("begin transaction read only")
    return (await client.query(text, params)).rows as TeamRow[]
  } finally {
    await client.query("rollback").catch(() => {})
    client.release()
  }
}

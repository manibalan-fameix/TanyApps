import { eq } from "drizzle-orm"

import { unscopedDb } from "@/lib/db/client"
import { users } from "@/lib/db/schema"

/**
 * Who is signed in, for the account button in the top bar. A phone sign-in has no name or email in the session,
 * so read the account row and fall back to the role and the phone number.
 */
export async function accountShown(
  session: { id: string; name?: string | null; email?: string | null },
  role?: string,
): Promise<{ name: string; email: string; avatar?: string; named: boolean }> {
  let row: { name: string | null; email: string | null; phone: string | null; image: string | null } | undefined
  try {
    ;[row] = await unscopedDb
      .select({ name: users.name, email: users.email, phone: users.phone, image: users.image })
      .from(users)
      .where(eq(users.id, session.id))
      .limit(1)
  } catch {
    // Dev demo without a database: keep what the session has.
  }
  const phone = row?.phone ? prettyPhone(row.phone) : ""
  const contact = session.email || row?.email || phone
  const real = row?.name || session.name || ""
  const name = real || (role === "owner" ? "Owner" : role === "manager" ? "Manager" : role ? "Staff" : "") || contact
  return { name, email: contact === name ? "" : contact, avatar: row?.image ?? undefined, named: Boolean(real) }
}

/** +919443411709 → +91 94434 11709 */
function prettyPhone(e164: string) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164)
  return m ? `+91 ${m[1]} ${m[2]}` : e164
}

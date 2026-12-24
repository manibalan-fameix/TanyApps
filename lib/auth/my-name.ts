"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"

import { getDealerContext } from "@/lib/auth/context"
import { unscopedDb } from "@/lib/db/client"
import { users } from "@/lib/db/schema"

/** The signed-in person's own name (first and second), shown in the account menu. Only ever changes their own row. */
export async function saveMyName(first: string, second: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") return { ok: false, error: "Please sign in again." }
  const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 40)
  const name = [clean(first), clean(second)].filter(Boolean).join(" ")
  if (!clean(first)) return { ok: false, error: "Enter your first name." }
  await unscopedDb.update(users).set({ name }).where(eq(users.id, ctx.user.id))
  revalidatePath("/", "layout")
  return { ok: true }
}

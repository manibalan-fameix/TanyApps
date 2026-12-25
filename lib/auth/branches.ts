import { getDealerContext } from "./context"

/** Whether the signed-in user has another branch of this business open to them. Cheap: read from the session's own list. */
export async function ownsSeveralBranches(dealerId: string): Promise<boolean> {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || ctx.role !== "owner") return false
  const brand = ctx.businesses?.find((b) => b.id === dealerId)?.branch?.brandId
  return Boolean(brand && ctx.businesses!.some((b) => b.id !== dealerId && b.branch?.brandId === brand))
}

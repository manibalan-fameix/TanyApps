import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"
import { menuItems } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { TENANT_HEADER } from "@/lib/tenant/host"
import { isOrderIndustry } from "@/lib/verticals"

const idsSchema = z.array(z.string().uuid()).max(64)
const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
})

export async function GET(request: Request) {
  const slug = request.headers.get(TENANT_HEADER)
  const dealer = slug ? await getPublicDealer(slug) : null
  if (!dealer || dealer.suspended || !isOrderIndustry(dealer.industry)) return reply([],404)
  const parsed = idsSchema.safeParse(new URL(request.url).searchParams.getAll("id"))
  if (!parsed.success) return reply([],400)
  const ids = [...new Set(parsed.data)]
  if (!ids.length) return reply([])
  const items = await scopedDb(dealer.id).menuItems.select(
    and(eq(menuItems.published,true),inArray(menuItems.id,ids)), {limit:64},
  )
  return reply(items.map(item => ({
    id:item.id,name:item.name,description:item.description,price:item.price,compareAt:item.compareAtPrice,
    portions:item.portions,imageUrl:item.imageUrl,isVeg:item.isVeg,isAvailable:item.isAvailable,
    isFeatured:item.isFeatured,categoryId:item.categoryId,categoryName:"",details:item.details,
  })))
}

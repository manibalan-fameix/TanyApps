"use server"

import { industrySession } from "@/lib/core/guards"
import { setPublicLocation } from "@/lib/tenant/settings"
import { enrolled } from "@/lib/seo/policy"
import { publicLocationSchema } from "@/lib/seo/location"
import { revalidatePath } from "next/cache"

export async function savePublicLocation(_previous: string, data: FormData) {
  const session = await industrySession("retail")
  if (!session?.owner || !enrolled(session.dealer)) return "Only the enrolled shop's owner can change its public location."
  if (data.get("action") === "remove") await setPublicLocation(session.dealer.id, null)
  else {
    if (data.get("confirm") !== "on") return "Confirm these details are accurate and may be published."
    const parsed = publicLocationSchema.safeParse({
      locality:data.get("locality"), city:data.get("city"), district:data.get("district"), state:data.get("state"),
      pin:data.get("pin"), serviceAreas:String(data.get("serviceAreas") ?? "").split(",").map(s=>s.trim()).filter(Boolean),
      confirmedAt:new Date().toISOString(),
    })
    if (!parsed.success) return "Check the place names and six-digit PIN."
    await setPublicLocation(session.dealer.id, parsed.data)
  }
  revalidatePath("/settings/business")
  return data.get("action") === "remove" ? "Public location removed." : "Public location saved."
}

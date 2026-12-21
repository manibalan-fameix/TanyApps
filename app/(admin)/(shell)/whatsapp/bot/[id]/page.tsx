import { notFound, redirect } from "next/navigation"

import { BotBuilder } from "@/components/whatsapp/bot-builder"
import { scopedDb } from "@/lib/db/scoped"
import { summariseHours } from "@/lib/hours"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { storeTerms } from "@/lib/verticals/terms"
import { BOT_RECIPES, botWords, builtIns, defaultAway, defaultFallback, defaultWelcome, isBuiltInKey, settingsWithDefaults } from "@/lib/whatsapp/bot-brain"
import { loadBot } from "@/lib/whatsapp/bot-settings"
import { whatsappPageState } from "@/lib/whatsapp/page-state"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"

export const metadata = { title: "WhatsApp automation" }
export const dynamic = "force-dynamic"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** One automation: `new` (optionally from a recipe, `?recipe=key`), a built-in answer by its key, or the shop's own by id. */
export default async function WhatsAppAutomationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ recipe?: string }> }) {
  const { dealer, owner } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const state = await whatsappPageState(dealer)
  if (!state.available) redirect("/whatsapp")
  const [{ id }, { recipe: recipeKey }] = await Promise.all([params, searchParams])

  const bot = await loadBot(scopedDb(dealer.id))
  const settings = settingsWithDefaults(bot?.settings)
  const terms = storeTerms(dealer.industry, dealer.businessType)
  const w = botWords(state.kind, terms.items, terms.catalogue, dealer.displayName)
  const shopName = dealer.displayName

  if (isBuiltInKey(id)) {
    const builtIn = builtIns(w)[id]
    const placeholder = builtIn.text === "welcome" ? defaultWelcome(w) : builtIn.text === "away" ? defaultAway(w, null) : builtIn.text === "fallback" ? defaultFallback(w) : null
    const inMenu = ["catalogue", "orders", "hours", "contact", "offers"].includes(id)
    return <BotBuilder kind="builtIn" builtIn={builtIn} settings={settings} placeholder={placeholder} hours={summariseHours(dealer.businessHours)} inMenu={inMenu} shopName={shopName} disabled={!owner} />
  }

  if (id === "new") {
    if (!owner) redirect("/whatsapp/bot")
    const recipe = recipeKey ? BOT_RECIPES.find((r) => r.key === recipeKey) : undefined
    const rule = recipe ? { name: recipe.name, keywords: recipe.keywords, reply: recipe.reply, menuTitle: recipe.menuTitle, enabled: false } : { name: "", keywords: [], reply: "", menuTitle: "", enabled: false }
    return <BotBuilder key={recipe?.key ?? "blank"} kind="custom" rule={rule} shopName={shopName} disabled={false} />
  }

  if (!UUID.test(id)) notFound()
  const rule = bot?.rules.find((r) => r.id === id)
  if (!rule) notFound()
  return <BotBuilder key={rule.id} kind="custom" rule={{ ...rule, name: rule.name || rule.menuTitle || rule.keywords[0] || "" }} shopName={shopName} disabled={!owner} />
}

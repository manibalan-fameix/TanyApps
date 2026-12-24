import Link from "next/link"
import { redirect } from "next/navigation"

import { PageHeader } from "@/components/admin/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { type AutomationRow, AutomationList, RecipeList } from "@/components/whatsapp/bot-automations"
import { BotSwitchCard } from "@/components/whatsapp/bot-panel"
import { WhatsAppTabs } from "@/components/whatsapp/whatsapp-tabs"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { triggerOptions } from "@/lib/tany-whatsapp/automations/model"
import { storeTerms } from "@/lib/verticals/terms"
import { BOT_RECIPES, BUILT_IN_KEYS, botWords, builtIns, ruleName, settingsWithDefaults } from "@/lib/whatsapp/bot-brain"
import { loadBot } from "@/lib/whatsapp/bot-settings"
import { whatsappPageState } from "@/lib/whatsapp/page-state"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"
import { Add01Icon, ArrowUpRight01Icon, Link04Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "WhatsApp auto-reply" }
export const dynamic = "force-dynamic"

const DESCRIPTION =
  "Automations answer customers who write to your WhatsApp number at once: your menu, your items and prices, their order status, your hours and how to reach you. Add your own for the questions you get most. Every answer shows on the Chats tab, where you can switch the bot off for one customer."

export default async function WhatsAppBotPage() {
  const { dealer, owner } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const state = await whatsappPageState(dealer)
  if (!state.available) redirect("/whatsapp")

  const bot = await loadBot(scopedDb(dealer.id))
  const settings = settingsWithDefaults(bot?.settings)
  const terms = storeTerms(dealer.industry, dealer.businessType)
  const answers = builtIns(botWords(state.kind, terms.items, terms.catalogue, dealer.displayName))
  const counts = bot?.counts ?? {}
  const rules = bot?.rules ?? []
  const answered = Object.values(counts).reduce((a, b) => a + b, 0)

  const automations: AutomationRow[] = [
    ...rules.map((r) => ({
      id: r.id,
      name: ruleName(r),
      trigger: triggerOptions["keyword.matched"],
      condition: r.keywords.slice(0, 4).join(", ") + (r.keywords.length > 4 ? "…" : ""),
      on: r.enabled,
      setting: null,
      custom: true,
      replies: counts[`rule:${r.id}`] ?? 0,
    })),
    ...BUILT_IN_KEYS.map((key) => {
      const a = answers[key]
      return {
        id: key,
        name: a.name,
        trigger: triggerOptions[a.trigger],
        condition: a.condition ?? (a.keywords.length ? a.keywords.slice(0, 4).join(", ") + "…" : ""),
        on: a.setting ? settings[a.setting] : null,
        setting: a.setting,
        custom: false,
        replies: counts[a.countKey] ?? 0,
      }
    }),
  ]
  const recipes = BOT_RECIPES.filter((recipe) => !rules.some((r) => r.menuTitle === recipe.menuTitle || r.name === recipe.name))

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="WhatsApp" description={DESCRIPTION}>
        {owner ? <Link href="/whatsapp/bot/new" className={buttonVariants()}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />Create automation</Link> : null}
      </PageHeader>
      <WhatsAppTabs active="/whatsapp/bot" />
      {!state.connected ? (
        <Alert>
          <AlertTitle>Connect your number to switch auto-reply on</AlertTitle>
          <AlertDescription>
            <p>You can set up automations and try them now. They start answering once your WhatsApp number is connected.</p>
            <Link href="/whatsapp" className={buttonVariants({ size: "sm", className: "mt-2 no-underline!" })}><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />Connect number</Link>
          </AlertDescription>
        </Alert>
      ) : !state.inPlan ? (
        <Alert>
          <AlertTitle>Auto-reply comes with the Growth plan</AlertTitle>
          <AlertDescription>
            <p>Your automations are kept, but they do not answer on your current plan.</p>
            <Link href="/settings/billing" className={buttonVariants({ size: "sm", className: "mt-2 no-underline!" })}>See plans<HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Link>
          </AlertDescription>
        </Alert>
      ) : !state.sendingOn ? (
        <Alert>
          <AlertTitle>Sending is switched off</AlertTitle>
          <AlertDescription>Tany has not turned on WhatsApp messages yet, so automations do not answer customers.</AlertDescription>
        </Alert>
      ) : null}
      <BotSwitchCard
        on={bot?.enabled ?? false}
        disabled={!owner || !state.connected}
        answered={answered}
        lastReplyAt={bot?.lastReplyAt?.toISOString() ?? null}
        note={owner ? null : "Only the owner can change these."}
      />
      <AutomationList automations={automations} disabled={!owner} />
      <RecipeList recipes={recipes} disabled={!owner} />
    </div>
  )
}

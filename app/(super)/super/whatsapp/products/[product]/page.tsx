// One product: what Tany provides to its brands. Nothing about any individual business.
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { SimpleTable } from "@/components/data-table/simple-table"
import { EmptyState } from "@/components/restaurant/page-header"
import { ProductLogoTile, ProductStatus } from "@/components/super/whatsapp/product-parts"
import { CategoryBadge, TemplatePreview } from "@/components/super/whatsapp/templates/template-preview"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { requireSuperAdmin } from "@/lib/super/guard"
import { actionOptions, conditionOptions, triggerOptions } from "@/lib/tany-whatsapp/automations/model"
import { isActiveAutomationVertical, verticalRegistry } from "@/lib/tany-whatsapp/automations/vertical-registry"
import { findProduct, PRODUCT_TOOLS } from "@/lib/tany-whatsapp/products"
import { templateVariables } from "@/lib/tany-whatsapp/templates/model"
import { startersFor, type StarterTemplate } from "@/lib/tany-whatsapp/templates/starters"

type Props = { params: Promise<{ product: string }> }

export async function generateMetadata({ params }: Props) {
  return { title: findProduct((await params).product)?.name ?? "Product" }
}

const STEPS = [
  ["Tanyverse provides", "The technology, sources and starter templates."],
  ["Brand connects", "Its own Meta account."],
  ["Brand recharges", "Its own account."],
  ["Brand sends", "It manages its templates and runs its own messages."],
]

function Starter({ starter }: { starter: StarterTemplate }) {
  const variables = templateVariables(starter.body)
  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle>{starter.title}</CardTitle>
          <CategoryBadge category={starter.category} />
        </div>
        <CardDescription>{starter.purpose}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <TemplatePreview body={starter.body} buttons={starter.buttons} examples={starter.examples} compact />
        <p className="text-xs text-muted-foreground">
          {variables.length ? `${variables.length} ${variables.length === 1 ? "variable" : "variables"}` : "No variables"}
          {starter.buttons.length ? ` · Buttons: ${starter.buttons.map((b) => b.text).join(", ")}` : ""}
        </p>
        <code className="mt-auto truncate text-xs text-muted-foreground">{starter.key}</code>
      </CardContent>
    </Card>
  )
}

function Chips({ title, hint, items }: { title: string; hint: string; items: string[] }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{hint}</CardDescription>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Badge key={item} variant="secondary">
            {item}
          </Badge>
        ))}
      </CardContent>
    </Card>
  )
}

export default async function WhatsAppProductPage({ params }: Props) {
  await requireSuperAdmin()
  const product = findProduct((await params).product)
  if (!product) notFound()
  const detail = product.live && isActiveAutomationVertical(product.id) ? verticalRegistry[product.id] : null
  const starters = detail ? startersFor(product.id) : []
  const titleOf = (key: string) => starters.find((s) => s.key === key)?.title ?? key

  return (
    <div className="flex w-full flex-col gap-6">
      <Link href="/super/whatsapp/products" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-4" />
        All products
      </Link>
      <header className="flex items-center gap-4">
        <ProductLogoTile product={product} className="size-12" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="type-page">{product.name}</h1>
            <ProductStatus live={product.live} />
          </div>
          <p className="text-sm text-muted-foreground">{detail ? detail.description : "This product isn't available to businesses yet."}</p>
        </div>
      </header>

      {!detail ? (
        <EmptyState title={`${product.name} is coming soon`} body="Its starter templates and automation recipes will appear here when it launches." />
      ) : (
        <>
          <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <Card className="h-full">
                  <CardHeader>
                    <CardDescription>Step {i + 1}</CardDescription>
                    <CardTitle>{title}</CardTitle>
                    <CardDescription>{text}</CardDescription>
                  </CardHeader>
                </Card>
              </li>
            ))}
          </ol>
          <Tabs defaultValue="templates" className="gap-4">
            <TabsList>
              <TabsTrigger value="templates">Templates ({starters.length})</TabsTrigger>
              <TabsTrigger value="automations">Automations ({detail.recipes.length})</TabsTrigger>
              <TabsTrigger value="stack">Tech stack</TabsTrigger>
            </TabsList>
            <TabsContent value="templates" className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">Ready-made drafts. A brand edits its own copy and sends it to Meta for approval before use.</p>
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[...starters].sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false)).map((s) => (
                  <li key={s.key}>
                    <Starter starter={s} />
                  </li>
                ))}
              </ul>
            </TabsContent>
            <TabsContent value="automations">
              <SimpleTable
                searchPlaceholder="Search recipes..."
                columns={[{ title: "Recipe" }, { title: "Starts when" }, { title: "Condition" }, { title: "Suggested template" }]}
                rows={detail.recipes.map((r) => ({
                  id: r.id,
                  cells: [
                    r.name,
                    r.trigger.hours ? `${triggerOptions[r.trigger.type]} for ${r.trigger.hours} hours` : triggerOptions[r.trigger.type],
                    r.conditions.map((c) => `${conditionOptions[c.type]}: ${c.value.replaceAll("_", " ")}`).join(", ") || "None",
                    titleOf(r.suggestedTemplate),
                  ],
                }))}
              />
            </TabsContent>
            <TabsContent value="stack" className="grid gap-4 lg:grid-cols-3">
              <Chips title="Product tools" hint="Pages for the brand in the team's design" items={PRODUCT_TOOLS[product.id] ?? []} />
              <Chips title="Automation triggers" hint="What can start an automation" items={detail.automationTriggers.map((t) => triggerOptions[t])} />
              <Chips title="Automation actions" hint="What an automation can do" items={detail.automationActions.map((a) => actionOptions[a])} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}

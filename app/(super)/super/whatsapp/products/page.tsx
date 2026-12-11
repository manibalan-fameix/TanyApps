// The team's Products page (app/admin/products/page.tsx), with Tany's components.
import Link from "next/link"

import { PageHeader } from "@/components/restaurant/page-header"
import { ProductLogoTile, ProductStatus } from "@/components/super/whatsapp/product-parts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireSuperAdmin } from "@/lib/super/guard"
import { verticalRegistry, isActiveAutomationVertical } from "@/lib/tany-whatsapp/automations/vertical-registry"
import { TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { startersFor } from "@/lib/tany-whatsapp/templates/starters"
import { cn } from "@/lib/utils"

export const metadata = { title: "WhatsApp products" }

export default async function WhatsAppProductsPage() {
  await requireSuperAdmin()
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Products"
        description="What Tanyverse provides for each product. Brands connect their own Meta account, recharge it and run their own messages."
      />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {TEAM_PRODUCTS.map((p) => (
          <li key={p.id}>
            <Link href={`/super/whatsapp/products/${p.id}`} className="block h-full" aria-label={`${p.name}, ${p.live ? "live" : "coming soon"}`}>
              <Card className={cn("h-full transition-colors hover:bg-muted/40", !p.live && "opacity-75")}>
                <CardHeader>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <ProductLogoTile product={p} />
                    <ProductStatus live={p.live} />
                  </div>
                  <CardTitle>{p.name}</CardTitle>
                  <CardDescription>
                    {isActiveAutomationVertical(p.id) ? verticalRegistry[p.id].description : "Not yet available to businesses"}
                  </CardDescription>
                </CardHeader>
                {p.live && isActiveAutomationVertical(p.id) ? (
                  <CardContent className="mt-auto text-xs text-muted-foreground">
                    {startersFor(p.id).length} starter templates · {verticalRegistry[p.id].recipes.length} automation recipes
                  </CardContent>
                ) : null}
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

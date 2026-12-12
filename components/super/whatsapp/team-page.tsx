import Link from "next/link"

import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { PageHeader } from "@/components/restaurant/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { TeamProblem, TeamResult } from "@/lib/super/whatsapp-totals"
import { findProduct, TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { cn } from "@/lib/utils"

const PROBLEMS: Record<TeamProblem, { title: string; body: string }> = {
  not_configured: { title: "Connect the WhatsApp database", body: "Add WHATSAPP_DATABASE_URL to this server's settings, using the read-only login in docs/whatsapp/read-only-login.sql." },
  no_tables: { title: "This isn't the WhatsApp database, or it is out of date", body: "Some of the team's tables or columns are missing. Check the connection address and that the team's database updates are applied." },
  no_access: { title: "The database login can't read what these screens need", body: "Run the permissions in docs/whatsapp/read-only-login.sql for this login." },
  unreachable: { title: "The WhatsApp database can't be reached", body: "Check the connection address and that the database is running, then reload the page." },
}

/** The title, then either the page's content or a plain explanation of why the WhatsApp database can't be shown. */
export function TeamPage<T>({
  title,
  description,
  result,
  actions,
  children,
}: {
  title: string
  description: string
  result: TeamResult<T>
  actions?: React.ReactNode
  children: (data: T) => React.ReactNode
}) {
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title={title} description={description}>
        {actions}
      </PageHeader>
      {result.ok ? (
        <>
          {result.sample ? (
            <Alert>
              <AlertTitle>Test data on this computer</AlertTitle>
              <AlertDescription>These figures are made up for testing. The live WhatsApp database isn&apos;t connected.</AlertDescription>
            </Alert>
          ) : null}
          {children(result.data)}
        </>
      ) : (
        <Alert>
          <AlertTitle>{PROBLEMS[result.problem].title}</AlertTitle>
          <AlertDescription>{PROBLEMS[result.problem].body}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/** The team's product switcher: All, then each live product. Real links, so each view has its own address. */
export function ProductFilter({ base, active }: { base: string; active: string | null }) {
  const options = [{ id: null, name: "All products" }, ...TEAM_PRODUCTS.filter((p) => p.live)]
  return (
    <nav aria-label="Product" className="inline-flex w-fit max-w-full flex-wrap items-center rounded-2xl bg-muted p-1">
      {options.map((o) => (
        <Link
          key={o.id ?? "all"}
          href={o.id ? `${base}?product=${o.id}` : base}
          aria-current={active === o.id ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center rounded-full px-3 text-sm font-medium whitespace-nowrap hover:text-foreground",
            active === o.id ? "bg-background text-foreground shadow-sm" : "text-foreground/60",
          )}
        >
          {o.name}
        </Link>
      ))}
    </nav>
  )
}

export const productName = (id: string) => findProduct(id)?.name ?? "Unknown"
export const productHref = (id: string) => `/super/whatsapp/products/${id}`

export function ProductLink({ id }: { id: string }) {
  return findProduct(id) ? (
    <Link href={productHref(id)} className="font-medium text-primary underline underline-offset-4">
      {productName(id)}
    </Link>
  ) : (
    <span>{productName(id)}</span>
  )
}

export const viewProduct = (id: string) => <DataTableRowActions label={`Actions for ${productName(id)}`} actions={[{ label: "View", href: productHref(id) }]} />

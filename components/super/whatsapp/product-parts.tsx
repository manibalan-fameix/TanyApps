import { Badge } from "@/components/ui/badge"
import type { TeamProduct } from "@/lib/tany-whatsapp/products"

export function ProductLogoTile({ product, className = "size-10" }: { product: TeamProduct; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/brand/tany${product.id}-icon.svg`} alt="" className={className} />
}

export function ProductStatus({ live }: { live: boolean }) {
  return <Badge variant={live ? "default" : "secondary"}>{live ? "Live" : "Coming soon"}</Badge>
}

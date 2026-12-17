import { discovery } from "@/lib/seo/discovery"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ dealer: string; shard: string }> }) {
  const { dealer, shard } = await params
  return discovery(dealer, "shard", shard.endsWith(".xml") ? shard.slice(0, -4) : "")
}

import { discovery } from "@/lib/seo/discovery"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ dealer: string }> }) {
  return discovery((await params).dealer, "robots")
}

import type { Metadata } from "next"

import { tenantUrl } from "../env"

/**
 * What WhatsApp and Facebook show when a link is pasted: title, words and picture. The picture must be a full address; a locally
 * stored photo (development only, R2 is already full) is given the business's own host.
 */
export function linkPreview(slug: string, p: { title: string; description?: string; siteName: string; image?: string | null }): Metadata {
  const image = p.image ? (/^https?:\/\//.test(p.image) ? p.image : tenantUrl(slug, p.image)) : null
  return {
    openGraph: { type: "website", title: p.title, description: p.description, siteName: p.siteName, images: image ? [{ url: image }] : [] },
    twitter: { card: image ? "summary_large_image" : "summary", title: p.title, description: p.description, images: image ? [image] : [] },
  }
}

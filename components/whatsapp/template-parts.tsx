// Status and category tags for a business's templates, the same tags as the admin side's Templates screens
// (components/super/whatsapp/templates/template-preview.tsx), drawn with Tany's Badge so the store backend keeps its brand colours.
// The message preview itself is the shared one: it shows what the customer sees, in WhatsApp's own look.
import { Badge } from "@/components/ui/badge"
import type { CustomTemplateStatus, TemplateCategory } from "@/lib/whatsapp/template-model"

export { TemplatePreview } from "@/components/super/whatsapp/templates/template-preview"

export const STATUS_LABEL: Record<CustomTemplateStatus, string> = { draft: "Draft", pending: "In review", approved: "Approved", rejected: "Rejected" }
const STATUS_VARIANT = { draft: "secondary", pending: "secondary", approved: "live", rejected: "destructive" } as const

export function TemplateStatusBadge({ status }: { status: CustomTemplateStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>
}

export const CATEGORY_LABEL: Record<TemplateCategory, string> = { utility: "Utility", marketing: "Marketing" }

export function CategoryBadge({ category }: { category: TemplateCategory }) {
  return <Badge variant="secondary">{CATEGORY_LABEL[category]}</Badge>
}

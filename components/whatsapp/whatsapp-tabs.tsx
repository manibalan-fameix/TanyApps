import { SegmentLink, Segments } from "@/components/admin/segments"

const TABS = [
  { href: "/whatsapp", label: "Setup" },
  { href: "/whatsapp/chats", label: "Chats" },
  { href: "/whatsapp/bot", label: "Auto-reply" },
  { href: "/whatsapp/templates", label: "Templates" },
] as const

/** The WhatsApp screens, kept in the address so each can be linked to. */
export function WhatsAppTabs({ active }: { active: (typeof TABS)[number]["href"] }) {
  return (
    <Segments label="WhatsApp">
      {TABS.map((t) => (
        <SegmentLink key={t.href} href={t.href} active={t.href === active} testId={`wa-tab-${t.label.toLowerCase()}`}>
          {t.label}
        </SegmentLink>
      ))}
    </Segments>
  )
}

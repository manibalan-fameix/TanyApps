import { redirect } from "next/navigation"

import { adminNav } from "@/components/admin/nav-config"
import { PageHeader } from "@/components/restaurant/page-header"
import { SettingsHome, type SettingsSection } from "@/components/settings/settings-home"
import { getDealerContext } from "@/lib/auth/context"
import { worksOnline } from "@/lib/verticals"

export const metadata = { title: "Settings" }

/** Which card each settings page sits in, and what it is for. Which pages a business has comes from its menu (nav-config). */
const SECTIONS: { title: string; pages: Record<string, string> }[] = [
  {
    title: "Your business",
    pages: {
      "/settings/business": "Logo, name, city and the number customers call.",
      "/settings/gst": "Your GST registration, kept encrypted and seen only by you.",
      "/settings/branches": "Run all your branches from one account.",
      "/settings/hours": "The days and times you are open.",
      "/settings/location": "Where you are, and how far you go to customers.",
      "/settings/team": "Who can sign in to this business.",
    },
  },
  {
    title: "Your page",
    pages: {
      "/settings/storefront": "The words, photos and contact details customers see.",
      "/settings/theme": "Colours and corner style.",
      "/settings/domain": "Use a web address you own.",
    },
  },
  {
    title: "Orders and bookings",
    pages: {
      "/settings/ordering": "How customers order and pay, charges and GST.",
      "/settings/calendar": "When customers can book, and your phone calendar.",
      "/settings/returns": "What customers can report, and how long they have.",
      "/cabs/settings": "The rules that decide a fare and a booking.",
      "/settings/erp": "Keep prices, stock and orders in step with your software.",
      "/settings/shipping": "Book couriers from your own Shiprocket account.",
    },
  },
  {
    title: "Payments and plan",
    pages: {
      "/settings/payments": "Where the money from your customers goes.",
      "/settings/billing": "Your Tany plan and payment method.",
    },
  },
]

export default async function SettingsPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const { industry, businessType } = ctx.dealer
  const pages = adminNav(industry, worksOnline(industry, businessType)).items.find((i) => i.url === "/settings")?.items ?? []
  const known = new Set(SECTIONS.flatMap((s) => Object.keys(s.pages)))
  const sections: SettingsSection[] = [
    ...SECTIONS.map((s) => ({ title: s.title, links: Object.entries(s.pages).flatMap(([url, description]) => pages.filter((p) => p.url === url).map((p) => ({ ...p, description }))) })),
    // A page added to the menu but not described above still shows.
    { title: "More", links: pages.filter((p) => !known.has(p.url)).map((p) => ({ ...p, description: "" })) },
  ].filter((s) => s.links.length > 0)
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Settings" />
      <SettingsHome sections={sections} />
    </div>
  )
}

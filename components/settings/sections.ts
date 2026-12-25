import { adminNav } from "@/components/admin/nav-config"
import { worksOnline } from "@/lib/verticals"
import { Building03Icon, Calendar03Icon, Car01Icon, Clock01Icon, CreditCardIcon, DatabaseSync01Icon, DeliveryTruck01Icon, GlobeIcon, Invoice01Icon, Location01Icon, PaintBoardIcon, ReturnRequestIcon, Settings02Icon, ShoppingCart01Icon, Store01Icon, UserGroupIcon, Wallet01Icon, WebDesign01Icon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"

export type SettingsSection = { title: string; links: { title: string; description: string; url: string; icon: IconSvgElement }[] }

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

/** The picture on each page's tile. */
const ICONS: Record<string, IconSvgElement> = {
  "/settings/business": Store01Icon,
  "/settings/gst": Invoice01Icon,
  "/settings/branches": Building03Icon,
  "/settings/hours": Clock01Icon,
  "/settings/location": Location01Icon,
  "/settings/team": UserGroupIcon,
  "/settings/storefront": WebDesign01Icon,
  "/settings/theme": PaintBoardIcon,
  "/settings/domain": GlobeIcon,
  "/settings/ordering": ShoppingCart01Icon,
  "/settings/calendar": Calendar03Icon,
  "/settings/returns": ReturnRequestIcon,
  "/cabs/settings": Car01Icon,
  "/settings/erp": DatabaseSync01Icon,
  "/settings/shipping": DeliveryTruck01Icon,
  "/settings/payments": Wallet01Icon,
  "/settings/billing": CreditCardIcon,
}

/** The settings pages this business has, grouped as the Settings home shows them. */
export function settingsSections(industry: Parameters<typeof adminNav>[0], businessType: Parameters<typeof worksOnline>[1]): SettingsSection[] {
  const pages = adminNav(industry, worksOnline(industry, businessType)).items.find((i) => i.url === "/settings")?.items ?? []
  const known = new Set(SECTIONS.flatMap((s) => Object.keys(s.pages)))
  return [
    ...SECTIONS.map((s) => ({ title: s.title, links: Object.entries(s.pages).flatMap(([url, description]) => pages.filter((p) => p.url === url).map((p) => ({ title: p.title, url: p.url, description, icon: ICONS[url] ?? Settings02Icon }))) })),
    // A page added to the menu but not described above still shows.
    { title: "More", links: pages.filter((p) => !known.has(p.url)).map((p) => ({ title: p.title, url: p.url, description: "", icon: ICONS[p.url] ?? Settings02Icon })) },
  ].filter((s) => s.links.length > 0)
}

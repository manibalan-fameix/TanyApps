import type { IconSvgElement } from "@hugeicons/react"
import {
  Alert02Icon,
  Shield01Icon,
  Building03Icon,
  Car01Icon,
  ChartLineData01Icon,
  DashboardSquare01Icon,
  DeliveryTruck01Icon,
  Invoice01Icon,
  Mail01Icon,
  Notification01Icon,
  PercentCircleIcon,
  Restaurant01Icon,
  Search01Icon,
  Settings02Icon,
  ShoppingBag01Icon,
  SmartPhone01Icon,
  StarIcon,
  UserGroupIcon,
  UserMultiple02Icon,
  Wallet01Icon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons"

import { buildMenu } from "@/components/admin/nav-menu"

export type SuperNavItem = { title: string; url: string; icon: IconSvgElement }
export type SuperNavGroup = { label: string; items: SuperNavItem[] }

/** Every page by section. `superMenu` below arranges them into the left menu. */
export const superNavGroups: SuperNavGroup[] = [
  {
    label: "Main",
    items: [
      { title: "Overview", url: "/super", icon: DashboardSquare01Icon },
      {
        title: "Analytics",
        url: "/super/analytics",
        icon: ChartLineData01Icon,
      },
      { title: "Activity", url: "/super/activity", icon: Notification01Icon },
      { title: "Search", url: "/super/search", icon: Search01Icon },
    ],
  },
  {
    label: "WhatsApp",
    items: [
      { title: "WhatsApp overview", url: "/super/whatsapp", icon: WhatsappIcon },
      { title: "Message status", url: "/super/whatsapp/message-status", icon: Mail01Icon },
      { title: "Webhook health", url: "/super/whatsapp/webhooks", icon: ChartLineData01Icon },
      { title: "WhatsApp accounts", url: "/super/whatsapp/accounts", icon: WhatsappIcon },
      { title: "Setup requests", url: "/super/whatsapp/setup-requests", icon: Notification01Icon },
      { title: "Test & staging", url: "/super/whatsapp/test-staging", icon: Settings02Icon },
      { title: "WhatsApp products", url: "/super/whatsapp/products", icon: DashboardSquare01Icon },
    ],
  },
  {
    label: "Businesses",
    items: [
      {
        title: "All businesses",
        url: "/super/businesses",
        icon: Building03Icon,
      },
      { title: "Users", url: "/super/users", icon: UserGroupIcon },
      { title: "Vendor OTP access", url: "/super/otp-access", icon: SmartPhone01Icon },
      { title: "Customers", url: "/super/customers", icon: UserMultiple02Icon },
    ],
  },
  {
    label: "Money",
    items: [
      { title: "Revenue & plans", url: "/super/revenue", icon: Wallet01Icon },
      { title: "Bookings", url: "/super/bookings", icon: Invoice01Icon },
      { title: "Payment exceptions", url: "/super/payments", icon: Alert02Icon },
      { title: "Usage and cost", url: "/super/usage", icon: ChartLineData01Icon },
      { title: "Security trail", url: "/super/security", icon: Shield01Icon },
    ],
  },
  {
    label: "Dealerships",
    items: [
      { title: "Cars", url: "/super/cars", icon: Car01Icon },
      { title: "Leads", url: "/super/leads", icon: UserMultiple02Icon },
    ],
  },
  {
    label: "Restaurants",
    items: [
      { title: "Orders", url: "/super/orders", icon: ShoppingBag01Icon },
      { title: "Menu items", url: "/super/menu", icon: Restaurant01Icon },
      { title: "Delivery", url: "/super/delivery", icon: DeliveryTruck01Icon },
      { title: "Coupons", url: "/super/coupons", icon: PercentCircleIcon },
    ],
  },
  {
    label: "Feedback",
    items: [
      { title: "Reviews", url: "/super/reviews", icon: StarIcon },
      { title: "Enquiries", url: "/super/enquiries", icon: Mail01Icon },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Platform", url: "/super/platform", icon: Settings02Icon },
    ],
  },
]

export const superNav: SuperNavItem[] = superNavGroups.flatMap((g) => g.items)

const urlsOf = (label: string) => superNavGroups.find((g) => g.label === label)!.items.map((i) => i.url)

/** The left menu, in the same short form as the store backends. */
export const superMenu = buildMenu(superNav, [
  [
    ...urlsOf("Main"),
    { title: "Businesses", icon: Building03Icon, urls: urlsOf("Businesses") },
    { title: "Money", icon: Wallet01Icon, urls: urlsOf("Money") },
  ],
  [
    { title: "Restaurants", icon: Restaurant01Icon, urls: urlsOf("Restaurants") },
    { title: "Dealerships", icon: Car01Icon, urls: urlsOf("Dealerships") },
    { title: "WhatsApp", icon: WhatsappIcon, urls: urlsOf("WhatsApp"), first: "Overview" },
    { title: "Feedback", icon: StarIcon, urls: urlsOf("Feedback") },
  ],
  urlsOf("System"),
])

export function superTitleFor(pathname: string): string {
  const exact = superNav.find((i) => i.url === pathname)
  if (exact) return exact.title
  const parent = [...superNav]
    .sort((a, b) => b.url.length - a.url.length)
    .find((i) => i.url !== "/super" && pathname.startsWith(`${i.url}/`))
  return parent
    ? parent.url === "/super/businesses"
      ? "Business"
      : parent.title
    : "Overview"
}

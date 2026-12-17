import type { IconSvgElement } from "@hugeicons/react"
import {
  Calendar03Icon,
  Car01Icon,
  CheckmarkBadge01Icon,
  DocumentValidationIcon,
  KanbanIcon,
  ChartLineData01Icon,
  Home01Icon,
  HelpCircleIcon,
  LinkSquare02Icon,
  DashboardSquare01Icon,
  DeliveryReturn01Icon,
  DeliveryTruck01Icon,
  Folder01Icon,
  Location01Icon,
  Mail01Icon,
  MapPinpoint01Icon,
  Megaphone01Icon,
  Notification01Icon,
  PercentCircleIcon,
  Image01Icon,
  RestaurantTableIcon,
  Store01Icon,
  Radio01Icon,
  Restaurant01Icon,
  ShoppingBag01Icon,
  SparklesIcon,
  StarIcon,
  Wallet01Icon,
  RouteIcon,
  Settings02Icon,
  UserMultiple02Icon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons"

import { copy } from "@/lib/copy"
import { offersCustomDomain } from "@/lib/domains/rollout"
import type { IndustryKey } from "@/lib/verticals"

const n = copy.admin.nav

export type NavMainItem = {
  title: string
  url: string
  icon: IconSvgElement
  /** Shows how many return conversations are waiting for the shop. */
  badge?: "returns"
  /** With `items`, the entry is a dropdown only: `url` marks its section but is not a page. */
  items?: { title: string; url: string }[]
}

const SHARE_TITLE = "Share & promote"

export const navMain: NavMainItem[] = [
  { title: n.dashboard, url: "/dashboard", icon: Home01Icon },
  {
    title: n.cars,
    url: "/cars",
    icon: Car01Icon,
    items: [
      { title: n.allCars, url: "/cars" },
      { title: n.addCar, url: "/cars/new" },
      { title: n.soldCars, url: "/cars/sold" },
    ],
  },
  {
    title: n.leads,
    url: "/leads",
    icon: UserMultiple02Icon,
    items: [
      { title: n.allLeads, url: "/leads" },
      { title: n.pipeline, url: "/leads/pipeline" },
    ],
  },
  { title: n.transfers, url: "/transfers", icon: RouteIcon },
  { title: SHARE_TITLE, url: "/campaigns", icon: Megaphone01Icon },
  { title: n.reports, url: "/reports", icon: ChartLineData01Icon },
  {
    title: n.settings,
    url: "/settings",
    icon: Settings02Icon,
    items: [
      { title: "Business details", url: "/settings/business" },
      { title: n.hours, url: "/settings/hours" },
      { title: n.theme, url: "/settings/theme" },
      { title: "Custom domain", url: "/settings/domain" },
      { title: n.team, url: "/settings/team" },
      { title: n.billing, url: "/settings/billing" },
      { title: n.payments, url: "/settings/payments" },
    ],
  },
]

export type NavGroup = { label: string; items: NavMainItem[] }

const motorsSettings = navMain.find((i) => i.url === "/settings")!
/** The settings every product shares: the Motos list without the pages only some products are offered. */
const settingsFor = (industry: IndustryKey) => ({
  ...motorsSettings,
  items: motorsSettings.items!.filter((i) => i.url !== "/settings/domain" || offersCustomDomain(industry)),
})

/**
 * Sidebar for car showrooms, in the retail layout: labelled sections of flat links, with only Settings opening a sub-list.
 * Built from the same pages as `navMain`, so page titles and placeholders stay as they were.
 */
export const navMotorsGroups: NavGroup[] = [
  {
    label: "Main",
    items: [
      { title: n.dashboard, url: "/dashboard", icon: DashboardSquare01Icon },
      { title: SHARE_TITLE, url: "/campaigns", icon: Megaphone01Icon },
    ],
  },
  {
    label: "Inventory",
    items: [
      { title: n.allCars, url: "/cars", icon: Car01Icon },
      { title: n.soldCars, url: "/cars/sold", icon: CheckmarkBadge01Icon },
    ],
  },
  {
    label: "Customers",
    items: [
      { title: n.allLeads, url: "/leads", icon: UserMultiple02Icon },
      { title: n.pipeline, url: "/leads/pipeline", icon: KanbanIcon },
      { title: n.transfers, url: "/transfers", icon: DocumentValidationIcon },
    ],
  },
  { label: "Insights", items: [{ title: n.reports, url: "/reports", icon: ChartLineData01Icon }] },
  { label: "System", items: [settingsFor("motors")] },
]

/**
 * Sidebar for restaurants: the same seven sections as the Lala Sweets admin (Main, Catalog, Delivery, Customers,
 * Payments, Insights, System). Only Settings opens a sub-list, because Tanyverse's settings are shared with every industry.
 */
export const navRestaurantGroups: NavGroup[] = [
  {
    label: "Main",
    items: [
      { title: n.dashboard, url: "/dashboard", icon: DashboardSquare01Icon },
      { title: "Orders", url: "/orders", icon: ShoppingBag01Icon },
      { title: "Returns", url: "/returns", icon: DeliveryReturn01Icon, badge: "returns" },
      { title: "Home page", url: "/homepage", icon: Home01Icon },
      { title: "WhatsApp", url: "/whatsapp", icon: WhatsappIcon },
      { title: SHARE_TITLE, url: "/campaigns", icon: Megaphone01Icon },
    ],
  },
  {
    label: "Catalog",
    items: [
      { title: "Dishes", url: "/menu", icon: Restaurant01Icon },
      { title: "Categories", url: "/categories", icon: Folder01Icon },
      { title: "Coupons", url: "/coupons", icon: PercentCircleIcon },
      { title: "Banners", url: "/banners", icon: Image01Icon },
    ],
  },
  {
    label: "Delivery",
    items: [
      { title: "Delivery Partners", url: "/delivery-partners", icon: DeliveryTruck01Icon },
      { title: "Live Deliveries", url: "/live-deliveries", icon: Radio01Icon },
      { title: "Delivery Zones", url: "/delivery-zones", icon: Location01Icon },
    ],
  },
  {
    label: "Customers",
    items: [
      { title: "Customers", url: "/customers", icon: UserMultiple02Icon },
      { title: "Monthly orders", url: "/monthly", icon: Calendar03Icon },
      { title: "Reviews", url: "/reviews", icon: StarIcon },
      { title: "Table bookings", url: "/table-bookings", icon: RestaurantTableIcon },
      { title: "Enquiries", url: "/enquiries", icon: Mail01Icon },
    ],
  },
  { label: "Payments", items: [{ title: "Payments", url: "/payments", icon: Wallet01Icon }] },
  {
    label: "Insights",
    items: [
      { title: "Analytics", url: "/analytics", icon: ChartLineData01Icon },
      { title: "Order by Location", url: "/order-by-location", icon: MapPinpoint01Icon },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Notifications", url: "/notifications", icon: Notification01Icon },
      {
        ...settingsFor("restaurants"),
        items: [
          { title: "Storefront", url: "/settings/storefront" },
          { title: "Ordering", url: "/settings/ordering" },
          { title: "Returns", url: "/settings/returns" },
          { title: "Location & range", url: "/settings/location" },
          ...settingsFor("restaurants").items,
        ],
      },
    ],
  },
]

/** Every restaurant page, flat. Used for page titles and the phone "More" sheet. */
export const navRestaurant: NavMainItem[] = navRestaurantGroups.flatMap((g) => g.items)

/**
 * Sidebar for retail shops: the restaurant sections with shop wording, and no table bookings. Derived, so a page added to the
 * ordering admin shows up for both products.
 */
/** TanyRetail only: connecting the shop's ERP or billing software, listed right after Ordering. */
const withErp = (items: NonNullable<NavMainItem["items"]>) => {
  const at = items.findIndex((s) => s.url === "/settings/ordering")
  const erp = { title: "ERP & billing", url: "/settings/erp" }
  return at < 0 ? [...items, erp] : [...items.slice(0, at + 1), erp, ...items.slice(at + 1)]
}

export const navRetailGroups: NavGroup[] = navRestaurantGroups.map((g) => ({
  ...g,
  items: g.items
    .filter((i) => i.url !== "/table-bookings")
    .map((i) => (i.url === "/menu" ? { ...i, title: "Products", icon: Store01Icon } : i))
    .map((i) => (i.url === "/monthly" ? { ...i, title: "Monthly groceries" } : i))
    .map((i) => (i.url === "/settings" ? { ...i, items: withErp(i.items!.filter((s) => s.url !== "/settings/domain" || offersCustomDomain("retail"))) } : i)),
}))
export const navRetail: NavMainItem[] = navRetailGroups.flatMap((g) => g.items)

/** TanyExpert: bookings and a calendar where a shop has orders and deliveries. A professional's services are never returned or sent out. */
export const navExpertGroups: NavGroup[] = [
  {
    label: "Main",
    items: [
      { title: n.dashboard, url: "/dashboard", icon: DashboardSquare01Icon },
      { title: "Calendar", url: "/calendar", icon: Calendar03Icon },
      { title: "Bookings", url: "/orders", icon: CheckmarkBadge01Icon },
      { title: "Home page", url: "/homepage", icon: Home01Icon },
      { title: "WhatsApp", url: "/whatsapp", icon: WhatsappIcon },
      { title: SHARE_TITLE, url: "/campaigns", icon: Megaphone01Icon },
    ],
  },
  {
    label: "Services",
    items: [
      { title: "Services", url: "/menu", icon: SparklesIcon },
      { title: "Categories", url: "/categories", icon: Folder01Icon },
      { title: "Coupons", url: "/coupons", icon: PercentCircleIcon },
      { title: "Banners", url: "/banners", icon: Image01Icon },
    ],
  },
  {
    label: "Customers",
    items: [
      { title: "Customers", url: "/customers", icon: UserMultiple02Icon },
      { title: "Reviews", url: "/reviews", icon: StarIcon },
      { title: "Enquiries", url: "/enquiries", icon: Mail01Icon },
    ],
  },
  { label: "Payments", items: [{ title: "Payments", url: "/payments", icon: Wallet01Icon }] },
  { label: "Insights", items: [{ title: "Analytics", url: "/analytics", icon: ChartLineData01Icon }] },
  {
    label: "System",
    items: [
      { title: "Notifications", url: "/notifications", icon: Notification01Icon },
      {
        ...settingsFor("experts"),
        items: [
          { title: "Booking page", url: "/settings/storefront" },
          { title: "Bookings and calendar", url: "/settings/calendar" },
          { title: "Payment and charges", url: "/settings/ordering" },
          { title: "Location & range", url: "/settings/location" },
          ...settingsFor("experts").items,
        ],
      },
    ],
  },
]
export const navExperts: NavMainItem[] = navExpertGroups.flatMap((g) => g.items)

export const navCabsGroups: NavGroup[] = [
  { label: "Main", items: [{ title: n.dashboard, url: "/dashboard", icon: DashboardSquare01Icon }, { title: SHARE_TITLE, url: "/campaigns", icon: Megaphone01Icon }] },
  {
    label: "Bookings",
    items: [
      { title: "Bookings", url: "/cabs/bookings", icon: ShoppingBag01Icon },
      { title: "New booking", url: "/cabs/bookings/new", icon: RouteIcon },
      { title: "Customers", url: "/cabs/customers", icon: UserMultiple02Icon },
    ],
  },
  {
    label: "Fleet",
    items: [
      { title: "Vehicles", url: "/cabs/vehicles", icon: Car01Icon },
      { title: "Vehicle classes", url: "/cabs/vehicle-classes", icon: Folder01Icon },
      { title: "Drivers", url: "/cabs/drivers", icon: UserMultiple02Icon },
    ],
  },
  {
    label: "Pricing",
    items: [
      { title: "Rate cards", url: "/cabs/pricing", icon: Wallet01Icon },
      { title: "Extra charges", url: "/cabs/pricing/surcharges", icon: PercentCircleIcon },
      { title: "Tour packages", url: "/cabs/packages", icon: RouteIcon },
    ],
  },
  {
    label: "System",
    items: [{ ...settingsFor("cabs"), items: [{ title: "Fares, GST and rules", url: "/cabs/settings" }, ...settingsFor("cabs").items] }],
  },
]
export const navCabs: NavMainItem[] = navCabsGroups.flatMap((g) => g.items)

export type NavTab = { href: string; icon: IconSvgElement; label: string; isActive: (pathname: string) => boolean }

const under = (pathname: string, url: string) => pathname === url || pathname.startsWith(`${url}/`)

/**
 * How the admin shell looks per industry. A `Record<IndustryKey, ...>`, so adding an industry to the registry fails to
 * compile until its navigation is described here.
 */
export type AdminNavSpec = {
  /** Sidebar groups; null means the flat `items` list. */
  groups: NavGroup[] | null
  items: NavMainItem[]
  /** The "recent cars" block under the main nav. */
  showRecentCars: boolean
  /** The prominent "add" button in the sidebar and on the phone tab bar. */
  addItem: { href: string; label: string }
  /** Phone tab bar: the second tab (the catalogue) and the fourth (the inbox). */
  catalogueTab: NavTab
  inboxTab: NavTab
  /** Pages with their own tab, so "More" lists everything else. */
  tabUrls: string[]
}

export const ADMIN_NAV: Record<IndustryKey, AdminNavSpec> = {
  motors: {
    groups: navMotorsGroups,
    items: navMain,
    showRecentCars: true,
    addItem: { href: "/cars/new", label: n.addCar },
    catalogueTab: { href: "/cars", icon: Car01Icon, label: n.cars, isActive: (p) => under(p, "/cars") && p !== "/cars/new" },
    inboxTab: { href: "/leads", icon: UserMultiple02Icon, label: n.leads, isActive: (p) => under(p, "/leads") },
    tabUrls: ["/dashboard", "/cars", "/leads"],
  },
  restaurants: {
    groups: navRestaurantGroups,
    items: navRestaurant,
    showRecentCars: false,
    addItem: { href: "/menu/new", label: "Add dish" },
    catalogueTab: { href: "/menu", icon: Restaurant01Icon, label: "Menu", isActive: (p) => under(p, "/menu") && p !== "/menu/new" },
    inboxTab: { href: "/orders", icon: ShoppingBag01Icon, label: "Orders", isActive: (p) => under(p, "/orders") },
    tabUrls: ["/dashboard", "/menu", "/orders"],
  },
  retail: {
    groups: navRetailGroups,
    items: navRetail,
    showRecentCars: false,
    addItem: { href: "/menu/new", label: "Add product" },
    catalogueTab: { href: "/menu", icon: Store01Icon, label: "Products", isActive: (p) => under(p, "/menu") && p !== "/menu/new" },
    inboxTab: { href: "/orders", icon: ShoppingBag01Icon, label: "Orders", isActive: (p) => under(p, "/orders") },
    tabUrls: ["/dashboard", "/menu", "/orders"],
  },
  experts: {
    groups: navExpertGroups,
    items: navExperts,
    showRecentCars: false,
    addItem: { href: "/menu/new", label: "Add service" },
    catalogueTab: { href: "/calendar", icon: Calendar03Icon, label: "Calendar", isActive: (p) => under(p, "/calendar") },
    inboxTab: { href: "/orders", icon: CheckmarkBadge01Icon, label: "Bookings", isActive: (p) => under(p, "/orders") },
    tabUrls: ["/dashboard", "/calendar", "/orders"],
  },
  // Not selectable yet (Vertical.adminReady is false). Phase 1 replaces this with the real cab navigation.
  cabs: {
    groups: navCabsGroups,
    items: navCabs,
    showRecentCars: false,
    addItem: { href: "/cabs/bookings/new", label: "New booking" },
    catalogueTab: { href: "/cabs/vehicles", icon: Car01Icon, label: "Vehicles", isActive: (p) => under(p, "/cabs/vehicles") },
    inboxTab: { href: "/cabs/bookings", icon: ShoppingBag01Icon, label: "Bookings", isActive: (p) => under(p, "/cabs/bookings") },
    tabUrls: ["/dashboard", "/cabs/vehicles", "/cabs/bookings"],
  },
}

export const navSecondary = {
  help: { title: n.help, url: "/help", icon: HelpCircleIcon },
  viewPage: { title: n.viewPage, icon: LinkSquare02Icon },
}

/** Destinations reachable from the sidebar and user menu that have no screen yet. */
export const userMenuPages = [
  { title: n.upgrade, url: "/settings/plan" },
  { title: n.account, url: "/settings/account" },
  { title: n.billing, url: "/settings/billing" },
  { title: n.notifications, url: "/settings/notifications" },
]

const allPages: { title: string; url: string }[] = [
  ...[...navMain, ...navRestaurant, ...navRetail, ...navCabs, ...navExperts].flatMap((i) => [
    { title: i.title, url: i.url },
    ...(i.items ?? []),
  ]),
  { title: n.help, url: "/help" },
  ...userMenuPages,
  { title: n.recentCars, url: "/cars" },
]

export function pageFor(pathname: string) {
  return allPages.find((p) => p.url === pathname)
}

/** Longest matching page, so /cars/new titles as "Add a car" and unknown children fall back to their parent. */
export function pageTitleFor(pathname: string): string {
  const exact = pageFor(pathname)
  if (exact) return exact.title
  const parent = [...allPages]
    .sort((a, b) => b.url.length - a.url.length)
    .find((p) => pathname.startsWith(`${p.url}/`))
  return parent?.title ?? n.dashboard
}

/** Sidebar and user-menu destinations without a screen yet, plus per-car pages. */
export function isPlaceholderPath(pathname: string): boolean {
  return Boolean(pageFor(pathname)) || /^\/cars\/[\w-]+$/.test(pathname)
}

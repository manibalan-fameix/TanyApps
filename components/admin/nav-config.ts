import type { IconSvgElement } from "@hugeicons/react"
import {
  Calendar03Icon,
  Car01Icon,
  CheckmarkBadge01Icon,
  ChartLineData01Icon,
  Home01Icon,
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

import { buildMenu, type MenuBlock, type MenuLayout } from "@/components/admin/nav-menu"
import { copy } from "@/lib/copy"
import { canHaveBranches } from "@/lib/dealers/branches"
import { offersCustomDomain } from "@/lib/domains/rollout"
import type { IndustryKey } from "@/lib/verticals"

const n = copy.admin.nav

export type NavMainItem = {
  title: string
  url: string
  icon: IconSvgElement
  /** Shows how many return conversations are waiting for the shop. */
  badge?: "returns"
  /** The pages inside this one, for search, page titles and the Settings home. The left menu shows the entry as one row. */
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
    ],
  },
  { title: n.leads, url: "/leads", icon: UserMultiple02Icon },
  { title: SHARE_TITLE, url: "/campaigns", icon: Megaphone01Icon },
  { title: n.reports, url: "/reports", icon: ChartLineData01Icon },
  { title: n.notifications, url: "/notifications", icon: Notification01Icon },
  {
    title: n.settings,
    url: "/settings",
    icon: Settings02Icon,
    items: [
      { title: "Business details", url: "/settings/business" },
      { title: "GST details", url: "/settings/gst" },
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
  items: motorsSettings
    .items!.filter((i) => i.url !== "/settings/domain" || offersCustomDomain(industry))
    .flatMap((i) => (i.url === "/settings/business" && canHaveBranches(industry) ? [i, { title: "Branches", url: "/settings/branches" }] : [i])),
})

/**
 * Pages for car showrooms, by section.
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
      { title: n.cars, url: "/cars", icon: Car01Icon },
    ],
  },
  { label: "Customers", items: [{ title: n.leads, url: "/leads", icon: UserMultiple02Icon }] },
  { label: "Insights", items: [{ title: n.reports, url: "/reports", icon: ChartLineData01Icon }] },
  { label: "System", items: [{ title: n.notifications, url: "/notifications", icon: Notification01Icon }, settingsFor("motors")] },
]

/**
 * Pages for restaurants, in the same seven sections as the Lala Sweets admin (Main, Catalog, Delivery, Customers,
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
 * Pages for retail shops: the restaurant sections with shop wording, and no table bookings. Derived, so a page added to the
 * ordering admin shows up for both products.
 */
/** TanyRetail only: connecting the shop's ERP or billing software and its courier account, listed right after Ordering. */
const withErp = (items: NonNullable<NavMainItem["items"]>) => {
  const at = items.findIndex((s) => s.url === "/settings/ordering")
  const erp = { title: "ERP & billing", url: "/settings/erp" }
  const shipping = { title: "Shipping", url: "/settings/shipping" }
  return at < 0 ? [...items, erp, shipping] : [...items.slice(0, at + 1), erp, shipping, ...items.slice(at + 1)]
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

/** Pages that only make sense when the professional goes to the customer at a set time. */
const VISIT_ONLY = new Set(["/calendar", "/settings/calendar", "/settings/location", "/settings/hours"])

/** A professional who works online (an influencer): the same admin without the calendar, opening hours and travel range. */
const navOnlineExpertGroups: NavGroup[] = navExpertGroups.map((g) => ({
  ...g,
  items: g.items.filter((i) => !VISIT_ONLY.has(i.url)).map((i) => (i.items ? { ...i, items: i.items.filter((s) => !VISIT_ONLY.has(s.url)) } : i)),
}))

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
  /** Every page by section. Search and the phone menu use these. */
  groups: NavGroup[]
  /** The same pages as the rows of the left menu. */
  menu: MenuBlock[]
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

/**
 * The left menu of each product: a dozen rows or fewer, as in the Wix dashboard, with related pages inside a row that opens.
 * A new page needs a place here as well as in its groups above (a test checks that none is missing).
 */
const WEBSITE = { title: "Website", icon: Home01Icon, urls: ["/homepage", "/banners"] }
const MARKETING = { title: "Marketing", icon: Megaphone01Icon, urls: ["/campaigns", "/whatsapp", "/coupons"] }
const CUSTOMERS = { title: "Customers", icon: UserMultiple02Icon, urls: ["/customers", "/reviews", "/enquiries"], first: "All customers" }
const ANALYTICS = { title: "Analytics", icon: ChartLineData01Icon, urls: ["/analytics", "/order-by-location"], first: "Overview" }
const SYSTEM = ["/notifications", "/settings"]

const orderingLayout = (catalogue: { title: string; icon: IconSvgElement; first: string }): MenuLayout => [
  [
    "/dashboard",
    { title: "Orders", icon: ShoppingBag01Icon, urls: ["/orders", "/table-bookings", "/monthly", "/returns"], first: "All orders" },
    { ...catalogue, urls: ["/menu", "/categories"] },
    { title: "Delivery", icon: DeliveryTruck01Icon, urls: ["/live-deliveries", "/delivery-partners", "/delivery-zones"] },
    "/payments",
  ],
  [WEBSITE, MARKETING, CUSTOMERS, ANALYTICS],
  SYSTEM,
]

const MENU_LAYOUT: Record<IndustryKey, MenuLayout> = {
  motors: [
    ["/dashboard", "/cars", "/leads"],
    ["/campaigns", "/reports"],
    SYSTEM,
  ],
  restaurants: orderingLayout({ title: "Menu", icon: Restaurant01Icon, first: "Dishes" }),
  retail: orderingLayout({ title: "Products", icon: Store01Icon, first: "All products" }),
  experts: [
    [
      "/dashboard",
      { title: "Bookings", icon: CheckmarkBadge01Icon, urls: ["/orders", "/calendar"], first: "All bookings" },
      { title: "Services", icon: SparklesIcon, urls: ["/menu", "/categories"], first: "All services" },
      "/payments",
    ],
    [WEBSITE, MARKETING, CUSTOMERS, ANALYTICS],
    SYSTEM,
  ],
  cabs: [
    [
      "/dashboard",
      { title: "Bookings", icon: ShoppingBag01Icon, urls: ["/cabs/bookings", "/cabs/bookings/new"], first: "All bookings" },
      { title: "Fleet", icon: Car01Icon, urls: ["/cabs/vehicles", "/cabs/vehicle-classes", "/cabs/drivers"] },
      { title: "Pricing", icon: Wallet01Icon, urls: ["/cabs/pricing", "/cabs/pricing/surcharges", "/cabs/packages"] },
    ],
    ["/cabs/customers", "/campaigns"],
    ["/settings"],
  ],
}

const menuOf = (industry: IndustryKey, groups: NavGroup[]) => buildMenu(groups.flatMap((g) => g.items), MENU_LAYOUT[industry])

export const ADMIN_NAV: Record<IndustryKey, AdminNavSpec> = {
  motors: {
    groups: navMotorsGroups,
    menu: menuOf("motors", navMotorsGroups),
    items: navMain,
    showRecentCars: true,
    addItem: { href: "/cars/new", label: n.addCar },
    catalogueTab: { href: "/cars", icon: Car01Icon, label: n.cars, isActive: (p) => under(p, "/cars") && p !== "/cars/new" },
    // Sold cars, Pipeline and RC transfers join the menu once they have screens.
    inboxTab: { href: "/leads", icon: UserMultiple02Icon, label: n.leads, isActive: (p) => under(p, "/leads") },
    tabUrls: ["/dashboard", "/cars", "/leads"],
  },
  restaurants: {
    groups: navRestaurantGroups,
    menu: menuOf("restaurants", navRestaurantGroups),
    items: navRestaurant,
    showRecentCars: false,
    addItem: { href: "/menu/new", label: "Add dish" },
    catalogueTab: { href: "/menu", icon: Restaurant01Icon, label: "Menu", isActive: (p) => under(p, "/menu") && p !== "/menu/new" },
    inboxTab: { href: "/orders", icon: ShoppingBag01Icon, label: "Orders", isActive: (p) => under(p, "/orders") },
    tabUrls: ["/dashboard", "/menu", "/orders"],
  },
  retail: {
    groups: navRetailGroups,
    menu: menuOf("retail", navRetailGroups),
    items: navRetail,
    showRecentCars: false,
    addItem: { href: "/menu/new", label: "Add product" },
    catalogueTab: { href: "/menu", icon: Store01Icon, label: "Products", isActive: (p) => under(p, "/menu") && p !== "/menu/new" },
    inboxTab: { href: "/orders", icon: ShoppingBag01Icon, label: "Orders", isActive: (p) => under(p, "/orders") },
    tabUrls: ["/dashboard", "/menu", "/orders"],
  },
  experts: {
    groups: navExpertGroups,
    menu: menuOf("experts", navExpertGroups),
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
    menu: menuOf("cabs", navCabsGroups),
    items: navCabs,
    showRecentCars: false,
    addItem: { href: "/cabs/bookings/new", label: "New booking" },
    catalogueTab: { href: "/cabs/vehicles", icon: Car01Icon, label: "Vehicles", isActive: (p) => under(p, "/cabs/vehicles") },
    inboxTab: { href: "/cabs/bookings", icon: ShoppingBag01Icon, label: "Bookings", isActive: (p) => under(p, "/cabs/bookings") },
    tabUrls: ["/dashboard", "/cabs/vehicles", "/cabs/bookings"],
  },
}

const ONLINE_EXPERT_NAV: AdminNavSpec = {
  ...ADMIN_NAV.experts,
  groups: navOnlineExpertGroups,
  menu: menuOf("experts", navOnlineExpertGroups),
  items: navOnlineExpertGroups.flatMap((g) => g.items),
  catalogueTab: { href: "/menu", icon: SparklesIcon, label: "Services", isActive: (p) => under(p, "/menu") && p !== "/menu/new" },
  tabUrls: ["/dashboard", "/menu", "/orders"],
}

/** The menu for one business. `online`: a professional whose work is done online (see `worksOnline`). */
export const adminNav = (industry: IndustryKey, online = false): AdminNavSpec => (online && industry === "experts" ? ONLINE_EXPERT_NAV : ADMIN_NAV[industry])

export const navSecondary = {
  viewPage: { title: n.viewPage, icon: LinkSquare02Icon },
}

/** Pages in the user menu. Help, Account and alert settings join once they have screens. */
export const userMenuPages = [
  { title: n.upgrade, url: "/settings/plan" },
  { title: n.billing, url: "/settings/billing" },
]

const allPages: { title: string; url: string }[] = [
  ...[...navMain, ...navRestaurant, ...navRetail, ...navCabs, ...navExperts].flatMap((i) => [
    { title: i.title, url: i.url },
    ...(i.items ?? []),
  ]),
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

/** Sidebar and user-menu destinations without a screen yet. */
export function isPlaceholderPath(pathname: string): boolean {
  return Boolean(pageFor(pathname))
}

import type { IconSvgElement } from "@hugeicons/react"
import {
  Calendar03Icon,
  CalendarSyncIcon,
  Car01Icon,
  ChartLineData01Icon,
  Clock01Icon,
  DeliveryTruck01Icon,
  Folder01Icon,
  Home01Icon,
  Image01Icon,
  Location01Icon,
  Megaphone01Icon,
  PaintBoardIcon,
  PercentCircleIcon,
  Restaurant01Icon,
  RouteIcon,
  SparklesIcon,
  Store01Icon,
  Upload04Icon,
  UserAdd01Icon,
  UserMultiple02Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons"

import type { IndustryKey } from "@/lib/verticals"

export type QuickAction = { title: string; href: string; icon: IconSvgElement }
export type QuickActionGroup = { title: string; description: string; actions: QuickAction[] }

// `?new=1` opens the page's own add form (see hooks/use-new-param.ts).
const campaign: QuickAction = { title: "Create a campaign", href: "/campaigns?new=1", icon: Megaphone01Icon }

const business: QuickActionGroup = {
  title: "Your business",
  description: "Keep your details, hours and team up to date.",
  actions: [
    { title: "Edit business details", href: "/settings/business", icon: Store01Icon },
    { title: "Set opening hours", href: "/settings/hours", icon: Clock01Icon },
    { title: "Change your theme", href: "/settings/theme", icon: PaintBoardIcon },
    { title: "Invite a teammate", href: "/settings/team", icon: UserAdd01Icon },
    { title: "Set up payments", href: "/settings/payments", icon: Wallet01Icon },
  ],
}

const ordering = (item: string, itemIcon: IconSvgElement, items: string): QuickActionGroup[] => [
  {
    title: items[0].toUpperCase() + items.slice(1),
    description: `Add ${items} and arrange them for customers.`,
    actions: [
      { title: `Add a ${item}`, href: "/menu/new", icon: itemIcon },
      { title: `Import ${items}`, href: "/menu/import", icon: Upload04Icon },
      { title: "Add a category", href: "/categories", icon: Folder01Icon },
    ],
  },
  {
    title: "Offers and marketing",
    description: "Bring customers in and back again.",
    actions: [
      { title: "Create a coupon", href: "/coupons?new=1", icon: PercentCircleIcon },
      { title: "Create a banner", href: "/banners?new=1", icon: Image01Icon },
      campaign,
      { title: "Edit your home page", href: "/homepage", icon: Home01Icon },
    ],
  },
  {
    title: "Delivery",
    description: "Who delivers, and where.",
    actions: [
      { title: "Add a delivery partner", href: "/delivery-partners?new=1", icon: DeliveryTruck01Icon },
      { title: "Add a delivery zone", href: "/delivery-zones?new=1", icon: Location01Icon },
    ],
  },
  business,
]

/** What the Quick Actions pop-up offers. A `Record<IndustryKey, ...>`, so a new industry has to say what its owners can add. */
export const QUICK_ACTIONS: Record<IndustryKey, QuickActionGroup[]> = {
  motors: [
    {
      title: "Cars",
      description: "List cars and see how they are doing.",
      actions: [
        { title: "Add a car", href: "/cars/new", icon: Car01Icon },
        { title: "See listing performance", href: "/reports", icon: ChartLineData01Icon },
      ],
    },
    { title: "Marketing", description: "Share your showroom and bring buyers in.", actions: [campaign] },
    business,
  ],
  restaurants: ordering("dish", Restaurant01Icon, "dishes"),
  retail: ordering("product", Store01Icon, "products"),
  experts: [
    {
      title: "Services",
      description: "What you offer, and when you are free.",
      actions: [
        { title: "Add a service", href: "/menu/new", icon: SparklesIcon },
        { title: "Add a category", href: "/categories", icon: Folder01Icon },
        { title: "Block time", href: "/calendar?new=1", icon: Calendar03Icon },
        { title: "Connect my calendar", href: "/settings/calendar", icon: CalendarSyncIcon },
      ],
    },
    ordering("service", SparklesIcon, "services").find((g) => g.title === "Offers and marketing")!,
    business,
  ],
  cabs: [
    {
      title: "Bookings",
      description: "Take trips from phone calls and walk-ins.",
      actions: [{ title: "New booking", href: "/cabs/bookings/new", icon: Calendar03Icon }],
    },
    {
      title: "Fleet",
      description: "Vehicles and the people who drive them.",
      actions: [
        { title: "Add a vehicle", href: "/cabs/vehicles?new=1", icon: Car01Icon },
        { title: "Add a driver", href: "/cabs/drivers?new=1", icon: UserMultiple02Icon },
        { title: "Add a vehicle class", href: "/cabs/vehicle-classes?new=1", icon: Folder01Icon },
      ],
    },
    {
      title: "Pricing",
      description: "What you charge for each kind of trip.",
      actions: [
        { title: "Add a rate card", href: "/cabs/pricing?new=1", icon: Wallet01Icon },
        { title: "Add an extra charge", href: "/cabs/pricing/surcharges?new=1", icon: PercentCircleIcon },
        { title: "Add a tour package", href: "/cabs/packages?new=1", icon: RouteIcon },
      ],
    },
    { title: "Marketing", description: "Share your business and bring riders in.", actions: [campaign] },
    business,
  ],
}

/** What one business is offered. A professional who works online has no hours, calendar or time to block. */
export function quickActions(industry: IndustryKey, online = false): QuickActionGroup[] {
  if (!online || industry !== "experts") return QUICK_ACTIONS[industry]
  return QUICK_ACTIONS.experts.map((g) => ({
    ...g,
    description: g.title === "Services" ? "What you offer, and for how much." : g.title === "Your business" ? "Keep your details and team up to date." : g.description,
    actions: g.actions.filter((a) => !/^\/(calendar|settings\/(calendar|hours))/.test(a.href)),
  }))
}

import type { Vertical } from "./types"

/**
 * TanyExpert: professionals who go to their customer (pet groomers, makeup artists, plumbers, electricians). It runs on the ordering
 * engine: a service is a catalogue item with a length, and a booking is an order of fulfilment "visit" with an appointment that holds
 * the time (lib/experts). Payments, refunds, coupons, customers and reviews are therefore the shops' own.
 * An influencer is the exception: the work is done online, so a booking has fulfilment "online" and a brief instead of an appointment
 * (`online` in expert-types.ts).
 * Razorpay: UNVERIFIED. `services` / `professional_services` is a guess at Route's category list; check it before the first linked
 * account is created, as for retail.
 */
export const experts: Vertical = {
  key: "experts",
  product: "tanyexpert",
  label: "Experts",
  blurb: "Pet groomers, makeup artists, plumbers, influencers and more. Share your services and take bookings.",
  businessNoun: "business",
  pageNoun: "booking page",
  itemNoun: "services",
  customerNoun: "customers",
  nameLabel: "Your name or business name",
  namePlaceholder: "Happy Paws Grooming",
  previewName: "Your Business",
  phoneLabel: "Mobile number customers can call",
  firstItemCta: "Add your first service",
  firstItemHref: "/menu/new",
  adminReady: true,
  planLimit: "menu_items",
  offeredPlans: ["free", "starter", "growth", "pro"],
  razorpay: { category: "services", subcategory: "professional_services" },
  paymentsPurpose: "customers can pay for their bookings online",
  tenantMobileNav: false,
  liveMessage: "Your booking page has its own link. Put it in your Instagram bio and share it on WhatsApp.",
  welcomeCta: "Add my first service",
  welcomeSteps: [
    "Add your services with their prices and how long each one takes.",
    "Set your working hours and connect your calendar, so customers only see times you are free.",
    "Share your booking link on Instagram and WhatsApp. Bookings arrive here.",
  ],
}

import type { Vertical } from "./types"

export const restaurants: Vertical = {
  key: "restaurants",
  product: "tanyeats",
  label: "Restaurants",
  blurb: "Restaurants, cafes and cloud kitchens. Share your menu and take table or order enquiries.",
  businessNoun: "restaurant",
  pageNoun: "menu page",
  itemNoun: "dishes",
  customerNoun: "guests",
  nameLabel: "Restaurant name",
  namePlaceholder: "Annapoorna Kitchen",
  previewName: "Your Restaurant",
  phoneLabel: "Mobile number guests can call",
  firstItemCta: "Add your first dish",
  firstItemHref: "/menu/new",
  adminReady: true,
  planLimit: "menu_items",
  offeredPlans: ["free", "starter", "growth", "pro"],
  // The owner's launch prices, set 2026-12-18, the same for TanyEats and TanyRetail. Yearly is the shared 11 months for 12.
  planPrices: { starter: 1_499, growth: 1_999, pro: 2_999 },
  // Razorpay's subcategory is singular: "restaurant" (checked 2026-10-21).
  razorpay: { category: "food", subcategory: "restaurant" },
  paymentsPurpose: "guests can pay for their orders online",
  tenantMobileNav: false,
  liveMessage: "Your menu page has its own link. Share it on WhatsApp and Instagram, and print it as a QR code for your tables.",
  welcomeCta: "Add my first dish",
  welcomeSteps: [
    "Add your dishes and group them into categories.",
    "Share your menu link on WhatsApp and Instagram, or print it as a QR code.",
    "Watch orders and guest messages arrive here.",
  ],
}

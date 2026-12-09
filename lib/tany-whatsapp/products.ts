/**
 * The team's product list (Fameix/Tany-whatsapp 03e82ec: lib/messaging/vertical-config.ts and lib/admin/workspace-products.ts).
 * Product details only. The super admin holds nothing about an individual business: each brand connects its own Meta account,
 * recharges it and runs its own messages.
 */
const PRODUCT_NAMES = {
  motos: "Tany Motos",
  eats: "Tany Eats",
  cabs: "Tany Cabs",
  ecom: "Tany Ecom",
  expert: "Tany Expert",
  gaming: "Tany Gaming",
  garage: "Tany Garage",
  meat: "Tany Meat",
  meds: "Tany Meds",
  retail: "Tany Retail",
  salon: "Tany Salon",
  sport: "Tany Sport",
} as const

export type TeamProductId = keyof typeof PRODUCT_NAMES

/** Products the team has switched on for WhatsApp. */
export const LIVE_PRODUCTS = ["motos", "eats", "retail"] as const satisfies readonly TeamProductId[]

/** The pages the team gives a brand for each live product. */
export const PRODUCT_TOOLS: Partial<Record<TeamProductId, string[]>> = {
  motos: ["Vehicles", "Leads", "Test Drives"],
  eats: ["Menu", "Orders", "Delivery"],
  retail: ["Products", "Orders"],
}

export type TeamProduct = { id: TeamProductId; name: string; live: boolean }

const all: TeamProduct[] = (Object.keys(PRODUCT_NAMES) as TeamProductId[]).map((id) => ({
  id,
  name: PRODUCT_NAMES[id],
  live: (LIVE_PRODUCTS as readonly string[]).includes(id),
}))

/** All 12, live products first, as on the team's Products page. */
export const TEAM_PRODUCTS: readonly TeamProduct[] = [...all.filter((p) => p.live), ...all.filter((p) => !p.live)]

export const findProduct = (id: string) => TEAM_PRODUCTS.find((p) => p.id === id) ?? null

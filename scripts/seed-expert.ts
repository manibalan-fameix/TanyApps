// Development demo data for TanyExpert: one pet groomer who visits homes, with services, working hours and a travel range.
// FAKE DATA ONLY: invented business and 9000000xxx phone number.
//
//   pnpm db:seed-expert        (reads .env.local; refuses unless the database is marked tany:environment=development)
//
// Idempotent: safe to run twice. Uses Node's native TypeScript support, hence explicit .ts imports.
import { execFileSync } from "node:child_process"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"
import { dealers } from "../lib/db/schema/dealers.ts"
import { menuCategories, menuItems } from "../lib/db/schema/menu.ts"
import { VISIT_ORDER_DEFAULTS } from "../lib/experts/defaults.ts"

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set")
// Same server-side check the package scripts use: development databases only.
execFileSync(process.execPath, ["scripts/db-env-guard.ts", "development"], { stdio: "inherit", env: process.env })

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const db = drizzle(pool)
const day = { open: "09:00", close: "19:00" }

const [dealer] = await db
  .insert(dealers)
  .values({
    slug: "demo-expert",
    displayName: "Happy Paws Grooming (demo)",
    industry: "experts",
    businessType: "pet_care",
    plan: "growth",
    city: "Chennai",
    phone: "+919000000105",
    trialEndsAt: new Date(Date.now() + 60 * 86_400_000),
    theme: { primary: "#9d174d", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "lg" },
    businessHours: { tue: day, wed: day, thu: day, fri: day, sat: day, sun: day },
    orderSettings: { ...VISIT_ORDER_DEFAULTS, deliveryFee: 100, freeDeliveryAbove: 1500 },
    serviceArea: { lat: 13.0418, lng: 80.2341, address: "T. Nagar, Chennai", radiusKm: 15 },
    profile: { tagline: "Gentle grooming at your doorstep", about: "We come to your home with our own table, dryer and shampoo, so your pet stays calm.", category: "Pet groomer" },
  })
  .onConflictDoUpdate({ target: dealers.slug, set: { displayName: "Happy Paws Grooming (demo)", industry: "experts", businessType: "pet_care" } })
  .returning()
const id = dealer.id

const cats: Record<string, string> = {}
for (const [i, name] of ["Grooming", "Bath & Spa", "Nail & Ear Care", "Pet Sitting"].entries()) {
  const [row] = await db
    .insert(menuCategories)
    .values({ dealerId: id, name, sortOrder: i })
    .onConflictDoUpdate({ target: [menuCategories.dealerId, menuCategories.name], set: { sortOrder: i } })
    .returning()
  cats[name] = row.id
}

const services = [
  { cat: "Grooming", name: "Full grooming at home", text: "Bath, blow dry, haircut, nail trim and ear cleaning.", price: 1499, minutes: 120, options: [{ label: "Small dog", price: 1499 }, { label: "Medium dog", price: 1799 }, { label: "Large dog", price: 2299 }] },
  { cat: "Grooming", name: "Haircut and styling", text: "Breed cut or a summer trim.", price: 899, minutes: 75 },
  { cat: "Bath & Spa", name: "Bath and blow dry", text: "Mild shampoo, conditioner and a warm dry.", price: 799, minutes: 60, options: [{ label: "Dog", price: 799 }, { label: "Cat", price: 699 }] },
  { cat: "Bath & Spa", name: "Tick and flea bath", text: "Medicated bath with a full coat check.", price: 999, minutes: 60 },
  { cat: "Nail & Ear Care", name: "Nail trim", text: "Quick and gentle.", price: 299, minutes: 30 },
  { cat: "Nail & Ear Care", name: "Ear cleaning", text: "Cleaning and a check for infection.", price: 249, minutes: 30 },
  { cat: "Pet Sitting", name: "Pet sitting, 3 hours", text: "Feeding, a walk and company at your home.", price: 600, minutes: 180 },
]
const have = new Set((await db.select({ name: menuItems.name }).from(menuItems).where(eq(menuItems.dealerId, id))).map((r) => r.name))
let added = 0
for (const [i, s] of services.entries()) {
  if (have.has(s.name)) continue
  await db.insert(menuItems).values({ dealerId: id, categoryId: cats[s.cat], name: s.name, description: s.text, price: s.price, portions: s.options ?? [], details: { durationMinutes: s.minutes }, sortOrder: i, isFeatured: i < 3 })
  added++
}
console.log(`seeded demo-expert (experts, pet care): ${services.length} services (${added} new), ${Object.keys(cats).length} categories`)
await pool.end()

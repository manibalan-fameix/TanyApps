// Development demo data for TanyExpert: a pet groomer who visits homes, and an influencer who works online.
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

// A second one who works online: no visits, hours or range, and a brief with every booking.
// Made-up counts, and links to the sites themselves rather than to anybody's real page.
const creatorPages = { instagram: "https://www.instagram.com/", instagramFollowers: 48200, youtube: "https://www.youtube.com/", youtubeSubscribers: 12500 }
const [creator] = await db
  .insert(dealers)
  .values({
    slug: "demo-influencer",
    displayName: "Priya Creates (demo)",
    industry: "experts",
    businessType: "influencer",
    plan: "growth",
    city: "Chennai",
    phone: "+919000000106",
    trialEndsAt: new Date(Date.now() + 60 * 86_400_000),
    theme: { primary: "#be185d", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "lg" },
    orderSettings: VISIT_ORDER_DEFAULTS,
    profile: { tagline: "Food, fashion and Chennai life", about: "I make short, honest videos for brands I would use myself.", category: "Content creator", ...creatorPages },
  })
  .onConflictDoUpdate({ target: dealers.slug, set: { displayName: "Priya Creates (demo)", industry: "experts", businessType: "influencer" } })
  .returning()
const creatorCats: Record<string, string> = {}
for (const [i, name] of ["Instagram Reels", "Stories & Posts", "YouTube", "UGC Videos", "Packages"].entries()) {
  const [row] = await db
    .insert(menuCategories)
    .values({ dealerId: creator.id, name, sortOrder: i })
    .onConflictDoUpdate({ target: [menuCategories.dealerId, menuCategories.name], set: { sortOrder: i } })
    .returning()
  creatorCats[name] = row.id
}
const reelGuide = {
  covered: ["1 reel of 30 seconds", "Brand tag and link in the caption", "1 round of changes"],
  notCovered: ["Running paid ads with the video", "Raw footage"],
  needs: ["Product sample", "Brand logo", "Key points to say"],
}
const promos = [
  { cat: "Instagram Reels", name: "Instagram reel", text: "30-second reel, your product.", price: 5000, options: [{ label: "1 reel", price: 5000 }, { label: "2 reels", price: 9000 }, { label: "Reel + story", price: 6000 }], guide: reelGuide },
  { cat: "Instagram Reels", name: "Collab reel", text: "Shared on both our pages.", price: 7500 },
  { cat: "Stories & Posts", name: "Story with your link", text: "Live for 24 hours.", price: 1500, options: [{ label: "1 story", price: 1500 }, { label: "3 stories", price: 4000 }] },
  { cat: "Stories & Posts", name: "Photo post", text: "One post, two photos.", price: 3000 },
  { cat: "YouTube", name: "YouTube video mention", text: "60 seconds in my video.", price: 8000 },
  { cat: "UGC Videos", name: "UGC video for your ads", text: "You post it on your page.", price: 4000 },
  { cat: "Packages", name: "Launch package", text: "2 reels, 3 stories, 1 post.", price: 14000 },
]
const haveCreator = new Set((await db.select({ name: menuItems.name }).from(menuItems).where(eq(menuItems.dealerId, creator.id))).map((r) => r.name))
for (const [i, s] of promos.entries()) {
  if (haveCreator.has(s.name)) continue
  await db.insert(menuItems).values({ dealerId: creator.id, categoryId: creatorCats[s.cat], name: s.name, description: s.text, price: s.price, portions: s.options ?? [], details: s.guide ? { guide: { ...s.guide, equipment: [], results: [] } } : {}, sortOrder: i, isFeatured: i < 3 })
}
console.log(`seeded demo-influencer (experts, influencer): ${promos.length} services, ${Object.keys(creatorCats).length} categories`)
console.log(`seeded demo-expert (experts, pet care): ${services.length} services (${added} new), ${Object.keys(cats).length} categories`)
await pool.end()

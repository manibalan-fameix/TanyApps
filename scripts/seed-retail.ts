// Development demo data for TanyRetail: one grocery shop with categories and products. FAKE DATA ONLY: invented shop,
// 9000000xxx phone number, made-up brands and barcodes.
//
//   pnpm db:seed-retail        (reads .env.local; refuses unless the database is marked tany:environment=development)
//
// Idempotent: safe to run twice. Uses Node's native TypeScript support, hence explicit .ts imports.
import { execFileSync } from "node:child_process"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"
import { dealers } from "../lib/db/schema/dealers.ts"
import { menuCategories, menuItems } from "../lib/db/schema/menu.ts"

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set")
// Same server-side check the package scripts use: development databases only.
execFileSync(process.execPath, ["scripts/db-env-guard.ts", "development"], { stdio: "inherit", env: process.env })

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const db = drizzle(pool)
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000)

const [dealer] = await db
  .insert(dealers)
  .values({
    slug: "demo-retail",
    displayName: "Demo Retail Mart",
    industry: "retail",
    businessType: "grocery",
    plan: "growth",
    city: "Chennai",
    phone: "+919000000104",
    trialEndsAt: inDays(60),
    theme: { primary: "#0f766e", primaryForeground: "#ffffff", accent: "#ca8a04", radius: "md" },
  })
  .onConflictDoUpdate({ target: dealers.slug, set: { displayName: "Demo Retail Mart", industry: "retail", businessType: "grocery" } })
  .returning()
const id = dealer.id

const cats: Record<string, string> = {}
for (const [i, name] of ["Staples", "Snacks", "Beverages", "Household"].entries()) {
  const [row] = await db
    .insert(menuCategories)
    .values({ dealerId: id, name, sortOrder: i })
    .onConflictDoUpdate({ target: [menuCategories.dealerId, menuCategories.name], set: { sortOrder: i } })
    .returning()
  cats[name] = row.id
}

const products = [
  { cat: "Staples", name: "Ponni rice 5 kg (demo)", price: 420, mrp: 460, stock: 40, brand: "DemoFarms", pack: "5 kg", gst: 5 },
  { cat: "Staples", name: "Toor dal 1 kg (demo)", price: 165, mrp: 180, stock: 25, brand: "DemoFarms", pack: "1 kg", gst: 5 },
  { cat: "Staples", name: "Sunflower oil 1 L (demo)", price: 155, mrp: 170, stock: 30, brand: "DemoPress", pack: "1 L", gst: 5 },
  { cat: "Staples", name: "Atta 2 kg (demo)", price: 98, mrp: 110, stock: 3, brand: "DemoMills", pack: "2 kg", gst: 5 },
  { cat: "Snacks", name: "Murukku 200 g (demo)", price: 60, mrp: 70, stock: 50, brand: "DemoSnacks", pack: "200 g", gst: 12 },
  { cat: "Snacks", name: "Banana chips 150 g (demo)", price: 55, mrp: 60, stock: 0, brand: "DemoSnacks", pack: "150 g", gst: 12 },
  { cat: "Snacks", name: "Biscuits family pack (demo)", price: 80, mrp: 90, stock: 60, brand: "DemoBake", pack: "400 g", gst: 18 },
  { cat: "Beverages", name: "Filter coffee powder 500 g (demo)", price: 290, mrp: 320, stock: 15, brand: "DemoBrew", pack: "500 g", gst: 5 },
  { cat: "Beverages", name: "Tea dust 250 g (demo)", price: 135, mrp: 150, stock: 22, brand: "DemoBrew", pack: "250 g", gst: 5 },
  { cat: "Beverages", name: "Mango drink 1.2 L (demo)", price: 75, mrp: 85, stock: 18, brand: "DemoFizz", pack: "1.2 L", gst: 12 },
  { cat: "Household", name: "Dishwash liquid 500 ml (demo)", price: 110, mrp: 125, stock: 20, brand: "DemoClean", pack: "500 ml", gst: 18 },
  { cat: "Household", name: "Floor cleaner 1 L (demo)", price: 185, mrp: 199, stock: 12, brand: "DemoClean", pack: "1 L", gst: 18 },
]
const have = new Set((await db.select({ name: menuItems.name }).from(menuItems).where(eq(menuItems.dealerId, id))).map((r) => r.name))
let added = 0
for (const [i, p] of products.entries()) {
  if (have.has(p.name)) continue
  await db.insert(menuItems).values({
    dealerId: id,
    categoryId: cats[p.cat],
    name: p.name,
    description: "Fake product for testing.",
    price: p.price,
    compareAtPrice: p.mrp,
    stockQuantity: p.stock,
    details: { brand: p.brand, packSize: p.pack, gst: p.gst, barcode: `890000000${String(i).padStart(4, "0")}` },
    sortOrder: i,
    isFeatured: i < 3,
  })
  added++
}
console.log(`seeded demo-retail (retail, grocery): ${products.length} products (${added} new), ${Object.keys(cats).length} categories`)
await pool.end()

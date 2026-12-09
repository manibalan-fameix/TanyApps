// Creates the TanyEats business "Copper Potz" (Nagercoil) and fills its menu, categories, banners, photos and storefront text.
// The menu, prices, address, phone, hours, logo and place photos come from copperpotz.com (demo-data/copper-potz/menu.json and
// images); other dish photos are Pexels stand-ins (photos.json, with credits). It makes no orders, reviews, customers or discounts.
//
//   DATABASE_URL=... node scripts/seed-copper-potz.ts --host=<database host> [--owner=<email>]
//
// --host must equal the host in DATABASE_URL, so it never runs against a database nobody named. Refuses if the address
// "copperpotz" already exists, unless --refresh is passed to fill that same restaurant again.
import { readFileSync } from "node:fs"

import { eq } from "drizzle-orm"

import { unscopedDb } from "../lib/db/client.ts"
import { scopedDb } from "../lib/db/scoped.ts"
import * as s from "../lib/db/schema/index.ts"
import { getStorage } from "../lib/storage/index.ts"

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const host = new URL(process.env.DATABASE_URL ?? "postgres://unset").hostname
if (!arg("host") || arg("host") !== host) throw new Error(`Pass --host=${host} to confirm the database to write to.`)

type Item = { name: string; category: string; price: number; veg: boolean; description: string; featured: boolean; ownPhoto: string | null }
const DIR = "demo-data/copper-potz"
const menu = JSON.parse(readFileSync(`${DIR}/menu.json`, "utf8")) as { categories: string[]; items: Item[] }
const photos = JSON.parse(readFileSync(`${DIR}/photos.json`, "utf8")) as Record<string, { id: number; src: string }>

const SLUG = "copperpotz"
const ADDRESS = "25/2, North Street, near Reliance Mall, Krishnan Coil, Nagercoil 629001"
const values = {
  slug: SLUG,
  displayName: "Copper Potz",
  industry: "restaurants" as const,
  city: "Nagercoil",
  phone: "+918940588599",
  // Growth: the menu is longer than Starter allows. Same 30-day trial as onboarding.
  plan: "growth",
  billingCycle: "monthly",
  trialEndsAt: new Date(Date.now() + 30 * 86_400_000),
  businessHours: Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "18:00", close: "23:00" }])),
  theme: { primary: "#173b2e", primaryForeground: "#ffffff", accent: "#c99143", radius: "md" as const },
  orderSettings: { acceptingOrders: true, delivery: true, pickup: true, dineIn: true, acceptCod: true, acceptOnline: true },
  serviceArea: { lat: 8.1866738, lng: 77.4321886, address: ADDRESS, radiusKm: 5 },
}

const [taken] = await unscopedDb.select({ id: s.dealers.id }).from(s.dealers).where(eq(s.dealers.slug, SLUG)).limit(1)
if (taken && !process.argv.includes("--refresh")) throw new Error(`"${SLUG}" already exists. Pass --refresh to fill it again.`)
// The owner is checked before anything is written. Creating the business, granting ownership and its audit entry happen together, as in onboarding.
const ownerEmail = arg("owner")?.trim().toLowerCase()
const [owner] = ownerEmail ? await unscopedDb.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, ownerEmail)).limit(1) : []
if (ownerEmail && !owner) throw new Error("That owner email has no account in this database yet.")
const dealer = taken
  ? (await unscopedDb.select().from(s.dealers).where(eq(s.dealers.id, taken.id)))[0]
  : await unscopedDb.transaction(async (tx) => {
      const [made] = await tx.insert(s.dealers).values(values).returning()
      if (owner) {
        await tx.insert(s.dealerUsers).values({ dealerId: made.id, userId: owner.id, role: "owner" })
        await tx.insert(s.securityAuditEvents).values({ actorType: "system", businessId: made.id, action: "business.created", targetType: "business", targetId: made.id, outcome: "success", metadata: { industry: "restaurants", via: "seed-copper-potz", ownerId: owner.id } })
      }
      return made
    })
const db = scopedDb(dealer.id)
const storage = getStorage()
const base = `dealers/${dealer.id}`
const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")

async function own(name: string, folder: string, ext = "jpg") {
  const k = `${base}/${folder}/${name}.${ext}`
  await storage.put(k, readFileSync(`${DIR}/images/${name}.${ext}`), ext === "png" ? "image/png" : "image/jpeg")
  return storage.publicUrl(k)
}

const placePhotos = []
for (const n of ["place-front", "place-dining", "place-lounge", "place-hall", "place-family", "place-evening"]) placePhotos.push(await own(n, "profile"))
await unscopedDb
  .update(s.dealers)
  .set({
    logoUrl: await own("logo", "logo", "png"),
    profile: {
      ...((dealer.profile as Record<string, unknown> | null) ?? {}),
      tagline: "The palace of deliciousness",
      about:
        "Good food, good people, good stories. We created Copper Potz around a simple idea: a meal should feel generous, thoughtful and worth slowing down for. Respect the ingredients, take care with every plate and make every guest feel welcome. Join us in Nagercoil for biryani, mandhi, tandoori, barbecue and cafe favourites, or celebrate with us in our banquet hall.",
      address: ADDRESS,
      category: "Cafe & multicuisine restaurant",
      website: "https://copperpotz.com/",
      instagram: "https://www.instagram.com/copper_potz/",
      facebook: "https://www.facebook.com/CopperPotzNagercoil/",
      mapsUrl: "https://maps.app.goo.gl/kwMRneCEHh8Caeja6",
      email: "copperpotz24@gmail.com",
      photos: placePhotos,
    },
  })
  .where(eq(s.dealers.id, dealer.id))

const existingCats = new Set((await db.menuCategories.select()).map((c) => c.name))
for (const [i, name] of menu.categories.entries()) if (!existingCats.has(name)) await db.menuCategories.insert({ name, sortOrder: i })
const catId = new Map((await db.menuCategories.select()).map((c) => [c.name, c.id]))
const have = new Map((await db.menuItems.select()).map((i) => [i.name, i]))

// Photos first, a few at a time. One photo may serve several dishes, so it is stored once.
const urls = new Map<string, string | null>()
const stored = new Map<number, Promise<string>>()
const fetchPhoto = (p: { id: number; src: string }) => {
  const k = `${base}/menu/pexels-${p.id}.jpg`
  const job = stored.get(p.id) ?? (async () => {
    if (!(await storage.head(k))) {
      const r = await fetch(p.src)
      if (!r.ok) throw new Error(`Photo ${p.id}: ${r.status}`)
      await storage.put(k, Buffer.from(await r.arrayBuffer()), "image/jpeg")
    }
    return storage.publicUrl(k)
  })()
  stored.set(p.id, job)
  return job
}
for (let i = 0; i < menu.items.length; i += 8)
  await Promise.all(menu.items.slice(i, i + 8).map(async (it) => urls.set(it.name, it.ownPhoto ? await own(it.ownPhoto, "menu") : photos[it.name] ? await fetchPhoto(photos[it.name]) : null)))

for (const [i, it] of menu.items.entries()) {
  const row = { name: it.name, description: it.description, categoryId: catId.get(it.category) ?? null, price: it.price, isVeg: it.veg, isFeatured: it.featured, imageUrl: urls.get(it.name) ?? null, sortOrder: i }
  const old = have.get(it.name)
  if (old) await db.menuItems.update(row, eq(s.menuItems.id, old.id))
  else await db.menuItems.insert(row)
}

if ((await db.banners.select()).length === 0) {
  const banners = [
    { title: "Biryani, made to share", subtitle: "Aromatic dum biryani, veg and non-veg", buttonLabel: "Order biryani", linkUrl: `/category/${key("Biryani & Pulao")}`, tone: "bold", image: "mutton-briyani" },
    { title: "Mandhi and Al-Faham", subtitle: "Smoky grills on a bed of mandhi rice", buttonLabel: "See mandhi", linkUrl: "/category/mandhi", tone: "dark", image: "al-faham-mandhi" },
    { title: "Straight from the tandoor", subtitle: "Tikkas, kababs and platters", buttonLabel: "See starters", linkUrl: "/category/tandoori-starters", tone: "soft", image: "chicken-tikka" },
    { title: "Sweet endings", subtitle: "Falooda, ice cream and Indian sweets", buttonLabel: "See desserts", linkUrl: `/category/${key("Falooda & Jigar Thanda")}`, tone: "soft", image: "banner-sweets" },
    { title: "Shakes, lassis and mojitos", subtitle: "Cool drinks for the whole table", buttonLabel: "See drinks", linkUrl: `/category/${key("Mojitos & Mocktails")}`, tone: "bold", image: "banner-beverages" },
  ]
  for (const [i, { image, ...b }] of banners.entries()) await db.banners.insert({ ...b, imageUrl: await own(image, "banner"), sortOrder: i, isActive: true })
}

console.log(`${taken ? "Refilled" : "Created"} ${values.displayName} (${SLUG}) on ${host}: ${menu.items.length} dishes, ${menu.categories.length} categories, ${stored.size} stock photos.`)
process.exit(0)

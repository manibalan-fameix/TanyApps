// Sales demo for Rahema (a makeup artist in Pollachi who also sells cosmetics and sells and rents outfits and jewellery).
// Two shops, each linking to the other with a banner:
//   rahema-makeover   TanyExpert (bridal makeup): packages with an advance to hold the date, the rest on the day.
//   rahema-cosmetics  TanyRetail (clothing): Buy tab (cosmetics, outfits) and Rent tab (lehengas, sarees, gowns, jewellery).
// SAMPLE DATA: prices, texts, dummy +9190000400xx phone numbers and Pexels stock photos. Both carry profile.demo, which shows the
// "Demo prepared by Tany" strip. Owned by the same login as the other demo shops (the owner of tanypetscare).
//
//   node --env-file-if-exists=.env.local scripts/db-env-guard.ts development && node --env-file-if-exists=.env.local scripts/seed-rahema-demo.ts
//
// Needs migration 0068 (rentals). Safe to run again: shops, categories, products and banners are matched by slug or name; photos
// already fetched are kept. Uses Node's native TypeScript support, hence explicit .ts imports.
import { existsSync, readFileSync, writeFileSync } from "node:fs"

import { and, eq } from "drizzle-orm"

import { unscopedDb as db } from "../lib/db/client.ts"
import * as s from "../lib/db/schema/index.ts"
import { getStorage } from "../lib/storage/index.ts"

const { dealers, dealerUsers, menuCategories, menuItems, banners } = s
const key = process.env.PEXELS_API_KEY?.trim()
if (!key) throw new Error("PEXELS_API_KEY is not set")
const storage = getStorage()
const BASE = (slug: string) => (process.env.ROOT_DOMAIN?.includes("tanystaging") ? `https://${slug}.tanystaging.in` : `http://${slug}.localhost:3000`)

// ---------- photos ----------
type Photo = { id: number; width: number; height: number; url: string; alt?: string; photographer: string; photographer_url: string; src: { large: string; large2x: string; portrait: string } }
const used = new Set<number>()
const credits: string[] = []
const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")

async function photo(what: string, query: string, orientation: "portrait" | "landscape", file: string, skip: number = 0): Promise<string | null> {
  const objectKey = `dealers/rahema-demo/${file}-pexels.jpg`
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=30`, { headers: { Authorization: key! } })
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)))
      continue
    }
    if (!res.ok) throw new Error(`Pexels search failed: ${res.status}`)
    const found = ((await res.json()) as { photos?: Photo[] }).photos ?? []
    const best = found.filter((p) => !used.has(p.id) && p.width >= 1000)[skip] ?? found.find((p) => !used.has(p.id))
    if (!best) {
      console.warn(`  no photo for ${what}`)
      return null
    }
    used.add(best.id)
    const img = await fetch(orientation === "portrait" ? best.src.portrait : best.src.large2x)
    if (!img.ok) throw new Error(`download failed for ${what}`)
    await storage.put(objectKey, Buffer.from(await img.arrayBuffer()), "image/jpeg")
    credits.push(`- ${what}: [photo](${best.url}) by [${best.photographer}](${best.photographer_url}) on Pexels`)
    return storage.publicUrl(objectKey)
  }
  throw new Error("Pexels is rate limiting; run again later")
}

/** A stock file uploaded on an earlier run is kept, so running the script again does not fetch or credit it twice. */
const stored = async (objectKey: string) => ((await storage.head(objectKey)) ? storage.publicUrl(objectKey) : null)

/** Several photos for one search, for a service's past work. */
async function photos(what: string, query: string, count: number, file: string): Promise<string[]> {
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    const name = `${file}-${i + 1}`
    const url = (await stored(`dealers/rahema-demo/${name}-pexels.jpg`)) ?? (await photo(`${what} ${i + 1}`, query, "portrait", name))
    if (url) out.push(url)
  }
  return out
}

type PexelsVideo = { id: number; url: string; image: string; user: { name: string; url: string }; video_files: { link: string; width: number | null; height: number | null; file_type: string }[] }

/** One Pexels video (an upright clip, at most 720 px wide) and its still, for a reel. */
async function reel(what: string, id: number): Promise<{ video: string; poster: string; link: string } | null> {
  const videoKey = `dealers/rahema-demo/reels/pexels-${id}.mp4`
  const posterKey = `dealers/rahema-demo/reels/pexels-${id}.jpg`
  const [video, poster] = [await stored(videoKey), await stored(posterKey)]
  if (video && poster) return { video, poster, link: "" }
  const res = await fetch(`https://api.pexels.com/videos/videos/${id}`, { headers: { Authorization: key! } })
  if (!res.ok) {
    console.warn(`  no video ${id} for ${what}: ${res.status}`)
    return null
  }
  const v = (await res.json()) as PexelsVideo
  const file = v.video_files.filter((f) => f.file_type === "video/mp4" && f.width && f.height && f.width <= 720 && f.height > f.width).sort((a, b) => b.width! - a.width!)[0]
  if (!file) {
    console.warn(`  video ${id} has no upright file`)
    return null
  }
  const [clip, still] = await Promise.all([fetch(file.link), fetch(v.image)])
  if (!clip.ok || !still.ok) throw new Error(`download failed for video ${id}`)
  await storage.put(videoKey, Buffer.from(await clip.arrayBuffer()), "video/mp4")
  await storage.put(posterKey, Buffer.from(await still.arrayBuffer()), "image/jpeg")
  credits.push(`- ${what}: [video](${v.url}) by [${v.user.name}](${v.user.url}) on Pexels`)
  return { video: storage.publicUrl(videoKey), poster: storage.publicUrl(posterKey), link: "" }
}

/** Adds past work and reels to the details page of one service, keeping what the rest of the script wrote. */
async function showWork(dealerId: string, name: string, work: { query: string; count: number }, reelIds: number[]) {
  const [row] = await db.select().from(menuItems).where(and(eq(menuItems.dealerId, dealerId), eq(menuItems.name, name))).limit(1)
  if (!row) throw new Error(`No service called ${name}`)
  const file = `work-${keyOf(name)}`
  const gallery = await photos(`Past work, ${name}`, work.query, work.count, file)
  const reels = (await Promise.all(reelIds.map((id) => reel(`Reel, ${name}`, id)))).filter((r) => r !== null)
  const guide = row.details.guide ?? { covered: [], notCovered: [], needs: [], equipment: [], results: [] }
  await db.update(menuItems).set({ details: { ...row.details, guide: { ...guide, work: gallery, reels } } }).where(eq(menuItems.id, row.id))
  console.log(`  ${name}: ${gallery.length} photos of past work, ${reels.length} reels`)
}

// ---------- shared ----------
const [owner] = await db.select({ userId: dealerUsers.userId }).from(dealerUsers).innerJoin(dealers, eq(dealers.id, dealerUsers.dealerId)).where(and(eq(dealers.slug, "tanypetscare"), eq(dealerUsers.role, "owner"))).limit(1)
if (!owner) throw new Error("No owner found for tanypetscare: the demo shops go to the same login")

const POLLACHI = { lat: 10.6609, lng: 77.0081, address: "Pollachi, Tamil Nadu 642001" }
const day = { open: "09:30", close: "20:30" }
const week = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: { open: "10:00", close: "18:00" } }
const theme = { primary: "#9f1239", primaryForeground: "#ffffff", accent: "#d4a373", radius: "lg" as const }

async function shop(values: typeof dealers.$inferInsert) {
  const [row] = await db
    .insert(dealers)
    .values(values)
    .onConflictDoUpdate({ target: dealers.slug, set: { displayName: values.displayName, industry: values.industry, businessType: values.businessType, profile: values.profile, orderSettings: values.orderSettings, serviceArea: values.serviceArea, theme: values.theme, plan: values.plan, city: values.city } })
    .returning()
  await db.insert(dealerUsers).values({ dealerId: row.id, userId: owner.userId, role: "owner" }).onConflictDoNothing()
  return row
}

async function categories(dealerId: string, names: string[]) {
  const out: Record<string, string> = {}
  for (const [i, name] of names.entries()) {
    const [row] = await db.insert(menuCategories).values({ dealerId, name, sortOrder: i }).onConflictDoUpdate({ target: [menuCategories.dealerId, menuCategories.name], set: { sortOrder: i } }).returning()
    out[name] = row.id
  }
  return out
}

type Item = { cat: string; name: string; text: string; price: number; compareAt?: number; options?: { label: string; price: number }[]; details: s.MenuItemDetails; stock?: number | null; query: string; featured?: boolean }

async function items(dealerId: string, cats: Record<string, string>, list: Item[], orientation: "portrait" | "landscape") {
  const have = new Map((await db.select().from(menuItems).where(eq(menuItems.dealerId, dealerId))).map((r) => [r.name, r]))
  for (const [i, it] of list.entries()) {
    const was = have.get(it.name)
    const imageUrl = was?.imageUrl?.includes("-pexels") ? was.imageUrl : await photo(it.name, it.query, orientation, keyOf(it.name))
    const row = { categoryId: cats[it.cat], name: it.name, description: it.text, price: it.price, compareAtPrice: it.compareAt ?? null, portions: it.options ?? [], details: it.details, stockQuantity: it.stock ?? null, imageUrl, sortOrder: i, isFeatured: it.featured ?? false }
    if (was) await db.update(menuItems).set(row).where(eq(menuItems.id, was.id))
    else await db.insert(menuItems).values({ dealerId, ...row })
    console.log(`  ${it.name}`)
  }
}

async function banner(dealerId: string, b: { title: string; subtitle: string; buttonLabel: string; linkUrl: string; promoText?: string; query: string; file: string; sortOrder: number }) {
  const [was] = await db.select().from(banners).where(and(eq(banners.dealerId, dealerId), eq(banners.title, b.title))).limit(1)
  const imageUrl = was?.imageUrl?.includes("-pexels") ? was.imageUrl : await photo(`Banner: ${b.title}`, b.query, "landscape", b.file)
  const row = { title: b.title, subtitle: b.subtitle, buttonLabel: b.buttonLabel, linkUrl: b.linkUrl, promoText: b.promoText ?? "", tone: "dark", imageUrl, sortOrder: b.sortOrder, isActive: true }
  if (was) await db.update(banners).set(row).where(eq(banners.id, was.id))
  else await db.insert(banners).values({ dealerId, ...row })
}

const instagram = { makeover: "https://www.instagram.com/rahema_makeover/", cosmetics: "https://www.instagram.com/rahema_cosmetics/" }

// ---------- 1. Rahema Makeover (TanyExpert) ----------
console.log("rahema-makeover")
const makeover = await shop({
  slug: "rahema-makeover",
  displayName: "Rahema Makeover",
  industry: "experts",
  businessType: "beauty",
  plan: "pro",
  city: "Pollachi",
  phone: "+919000040001",
  theme,
  businessHours: week,
  // Online payment holds the date with the advance; paying everything after the service stays possible.
  orderSettings: { visit: true, delivery: false, pickup: false, dineIn: false, gstPercent: 0, deliveryFee: 500, freeDeliveryAbove: 15000, acceptCod: true, acceptOnline: true },
  serviceArea: { ...POLLACHI, radiusKm: 60 },
  profile: {
    demo: true,
    tagline: "Bridal and celebrity makeup, at your venue",
    about: "Certified makeup artist from Pollachi. HD, Ultra HD and glossy bridal looks, hairstyling, draping and mehendi, at your home or wedding hall within 60 km. Getting married further away? Message us for an outstation quote.",
    category: "Makeup artist",
    instagram: instagram.makeover,
    instagramFollowers: 28300,
    address: POLLACHI.address,
  },
})
const mCats = await categories(makeover.id, ["Bridal Makeup", "Engagement & Reception", "Party Makeup", "Hair & Draping", "Mehendi"])
const fixed = (value: number) => ({ kind: "fixed" as const, value })
const bridalGuide = {
  covered: ["Skin prep and primer", "HD foundation and contouring", "Eye makeup with lashes", "Hairstyle and dupatta setting"],
  notCovered: ["Jewellery and outfit", "Makeup for guests"],
  needs: ["A chair near a window or a bright light", "A power point", "Clean, dry skin with no makeup"],
  equipment: [],
  results: [],
}
await items(makeover.id, mCats, [
  { cat: "Bridal Makeup", name: "HD bridal makeup", text: "Long-lasting HD look.", price: 18000, options: [{ label: "Bride", price: 18000 }, { label: "Bride + 2 guests", price: 24000 }], details: { durationMinutes: 180, advance: fixed(5000), guide: bridalGuide }, query: "indian bride makeup", featured: true },
  { cat: "Bridal Makeup", name: "Ultra HD bridal makeup", text: "Flawless for close-ups.", price: 25000, details: { durationMinutes: 210, advance: { kind: "percent", value: 30 }, guide: bridalGuide }, query: "bridal makeup close up indian", featured: true },
  { cat: "Bridal Makeup", name: "Glossy bridal look", text: "Dewy, glowing skin.", price: 20000, details: { durationMinutes: 180, advance: fixed(5000), guide: bridalGuide }, query: "indian bride glowing", featured: true },
  { cat: "Bridal Makeup", name: "Bridal trial session", text: "Try your look first.", price: 2500, details: { durationMinutes: 90 }, query: "makeup artist applying makeup" },
  { cat: "Engagement & Reception", name: "Engagement makeup", text: "Soft glam for the ring.", price: 12000, details: { durationMinutes: 120, advance: fixed(3000) }, query: "indian woman engagement makeup" },
  { cat: "Engagement & Reception", name: "Reception makeup", text: "Evening glam look.", price: 14000, details: { durationMinutes: 150, advance: fixed(3000) }, query: "indian woman reception gown makeup" },
  { cat: "Party Makeup", name: "Party makeup", text: "For functions and parties.", price: 3500, details: { durationMinutes: 60, advance: fixed(1000) }, query: "party makeup woman" },
  { cat: "Hair & Draping", name: "Bridal hairstyle", text: "Bun, braid or curls.", price: 3000, details: { durationMinutes: 60 }, query: "bridal hairstyle braid flowers" },
  { cat: "Hair & Draping", name: "Saree draping", text: "Neat pleats, pinned well.", price: 800, details: { durationMinutes: 30 }, query: "woman wearing saree draping" },
  { cat: "Mehendi", name: "Bridal mehendi", text: "Full hands and feet.", price: 4000, details: { durationMinutes: 180, advance: fixed(1000) }, query: "bridal mehndi hands" },
], "landscape")
await banner(makeover.id, { title: "Book your wedding date", subtitle: "Hold it with a small advance, pay the rest on the day", buttonLabel: "See bridal looks", linkUrl: "/menu", query: "indian wedding bride", file: "banner-wedding-date", sortOrder: 0 })
await banner(makeover.id, { title: "Rent your bridal outfit", subtitle: "Lehengas, silk sarees and jewellery sets at Rahema Cosmetics", buttonLabel: "Rent now", linkUrl: `${BASE("rahema-cosmetics")}/rent`, query: "red bridal lehenga", file: "banner-rent-outfit", sortOrder: 1 })

// Past work and reels: stock pictures and clips standing in for Rahema's own. Before and after pairs are left out on purpose: stock
// photos never show the same face without makeup and then with it, and two different women side by side would look fake.
await showWork(makeover.id, "HD bridal makeup", { query: "indian bride portrait", count: 6 }, [29575339, 29575336, 37690650])
await showWork(makeover.id, "Ultra HD bridal makeup", { query: "south indian bride jewellery", count: 6 }, [29575335, 29575338, 8031643])
await showWork(makeover.id, "Glossy bridal look", { query: "bride glowing makeup closeup", count: 6 }, [28520948, 29575341, 37400258])
await showWork(makeover.id, "Engagement makeup", { query: "indian woman traditional makeup portrait", count: 3 }, [35343982, 38190356])
await showWork(makeover.id, "Party makeup", { query: "glam makeup woman portrait", count: 3 }, [6648853])
await showWork(makeover.id, "Bridal mehendi", { query: "bridal mehndi design hands", count: 6 }, [15455199, 10340016, 27871598])

// ---------- 2. Rahema Cosmetics & Outfits (TanyRetail) ----------
console.log("rahema-cosmetics")
const cosmetics = await shop({
  slug: "rahema-cosmetics",
  displayName: "Rahema Cosmetics",
  industry: "retail",
  businessType: "textile",
  plan: "pro",
  city: "Pollachi",
  phone: "+919000040002",
  theme,
  businessHours: week,
  orderSettings: { pickup: true, delivery: true, minOrder: 0, acceptCod: true, gstPercent: 5, deliveryFee: 49, acceptOnline: false, freeDeliveryAbove: 999 },
  serviceArea: { ...POLLACHI, radiusKm: 15 },
  profile: {
    demo: true,
    tagline: "Cosmetics, outfits and jewellery to buy or rent",
    about: "Makeup and skin care picked by a working makeup artist, and bridal lehengas, silk sarees, gowns and jewellery sets to buy or rent. Collect from our Pollachi store, or get it delivered nearby.",
    category: "Cosmetics and bridal wear",
    instagram: instagram.cosmetics,
    instagramFollowers: 2333,
    address: POLLACHI.address,
  },
})
const cCats = await categories(cosmetics.id, ["Face", "Lips & Eyes", "Skin Care", "Outfits", "Bridal Lehengas", "Silk Sarees", "Gowns", "Jewellery Sets"])
const rent = (days: number, deposit: number) => ({ days, deposit })
const colour = (name: string, hex: string) => ({ name, hex })
await items(cosmetics.id, cCats, [
  // To buy.
  { cat: "Face", name: "HD Foundation, 30 ml", text: "Matte finish, 12 shades.", price: 1299, compareAt: 1499, options: [{ label: "Ivory", price: 1299 }, { label: "Beige", price: 1299 }, { label: "Honey", price: 1299 }], details: { gst: 18, fashion: { specs: [{ label: "Finish", value: "Matte" }] } }, stock: 24, query: "foundation bottle cosmetics", featured: true },
  { cat: "Face", name: "Compact Powder", text: "Oil control, all day.", price: 549, details: { gst: 18 }, stock: 30, query: "compact powder makeup" },
  { cat: "Face", name: "Makeup Setting Spray", text: "Locks makeup for hours.", price: 699, details: { gst: 18 }, stock: 18, query: "setting spray makeup bottle" },
  { cat: "Face", name: "Magic Drop Serum Primer", text: "Glow under makeup.", price: 899, compareAt: 1099, details: { gst: 18 }, stock: 12, query: "serum dropper bottle", featured: true },
  { cat: "Lips & Eyes", name: "Matte Lipstick", text: "Long-wear, 8 shades.", price: 399, options: [{ label: "Ruby Red", price: 399 }, { label: "Rose Nude", price: 399 }, { label: "Berry", price: 399 }], details: { gst: 18 }, stock: 40, query: "red lipstick", featured: true },
  { cat: "Lips & Eyes", name: "Kajal Pencil", text: "Smudge-proof black.", price: 199, details: { gst: 18 }, stock: 50, query: "kajal eyeliner pencil" },
  { cat: "Lips & Eyes", name: "Eyeshadow Palette, 12 shades", text: "Nudes to party shimmer.", price: 1199, details: { gst: 18 }, stock: 10, query: "eyeshadow palette" },
  { cat: "Skin Care", name: "Sunscreen SPF 50", text: "Light gel, no white cast.", price: 499, details: { gst: 18 }, stock: 36, query: "sunscreen tube", featured: true },
  { cat: "Skin Care", name: "Makeup Remover Cleansing Oil", text: "Melts waterproof makeup.", price: 599, details: { gst: 18 }, stock: 20, query: "cleansing oil bottle skincare" },
  { cat: "Outfits", name: "Party Wear Saree, Wine", text: "Georgette with sequins.", price: 2999, compareAt: 3999, options: [{ label: "Free size", price: 2999 }], details: { fashion: { colour: colour("Wine", "#722f37"), material: "Georgette", care: "Dry clean only" } }, stock: 6, query: "woman saree party wear", featured: true },
  { cat: "Outfits", name: "Anarkali Suit, Teal", text: "Flared, with dupatta.", price: 3499, options: [{ label: "S", price: 3499 }, { label: "M", price: 3499 }, { label: "L", price: 3499 }, { label: "XL", price: 3499 }], details: { fashion: { colour: colour("Teal", "#0f766e"), material: "Rayon", care: "Hand wash cold" } }, stock: 8, query: "anarkali dress woman" },
  // To rent: the price is the rent for the days given.
  { cat: "Bridal Lehengas", name: "Red Bridal Lehenga", text: "Zardozi work, with dupatta.", price: 6500, options: [{ label: "Free size", price: 6500 }], details: { rental: rent(3, 10000), fashion: { colour: colour("Red", "#b91c1c"), material: "Velvet with zardozi", care: "Dry clean only. We clean it after each rental.", specs: [{ label: "Occasion", value: "Wedding" }] } }, stock: 1, query: "red bridal lehenga", featured: true },
  { cat: "Bridal Lehengas", name: "Pastel Pink Lehenga", text: "Light net, mirror work.", price: 4500, options: [{ label: "Free size", price: 4500 }], details: { rental: rent(3, 7000), fashion: { colour: colour("Pink", "#f9a8d4"), material: "Net", specs: [{ label: "Occasion", value: "Engagement, reception" }] } }, stock: 2, query: "pink lehenga bride", featured: true },
  { cat: "Bridal Lehengas", name: "Gold Tissue Lehenga", text: "For the muhurtham.", price: 5500, options: [{ label: "Free size", price: 5500 }], details: { rental: rent(3, 9000), fashion: { colour: colour("Gold", "#ca8a04"), material: "Tissue silk" } }, stock: 1, query: "golden lehenga indian bride" },
  { cat: "Silk Sarees", name: "Kanjivaram Silk Saree, Maroon", text: "Pure silk, gold zari.", price: 2500, options: [{ label: "Free size", price: 2500 }], details: { rental: rent(3, 6000), fashion: { colour: colour("Maroon", "#7f1d1d"), material: "Pure silk, gold zari", specs: [{ label: "Occasion", value: "Wedding, muhurtham" }] } }, stock: 2, query: "kanjivaram silk saree", featured: true },
  { cat: "Silk Sarees", name: "Pattu Saree, Green and Pink", text: "Contrast border.", price: 2000, options: [{ label: "Free size", price: 2000 }], details: { rental: rent(3, 5000), fashion: { colour: colour("Green", "#15803d"), material: "Silk" } }, stock: 2, query: "silk saree green south indian" },
  { cat: "Gowns", name: "Reception Gown, Champagne", text: "Sequinned, with trail.", price: 3500, options: [{ label: "S", price: 3500 }, { label: "M", price: 3500 }, { label: "L", price: 3500 }], details: { rental: rent(2, 6000), fashion: { colour: colour("Champagne", "#e7d3b1"), material: "Net with sequins", specs: [{ label: "Occasion", value: "Reception" }] } }, stock: 1, query: "champagne evening gown woman" },
  { cat: "Gowns", name: "Christian Wedding Gown, White", text: "Lace, long veil.", price: 6000, options: [{ label: "S", price: 6000 }, { label: "M", price: 6000 }], details: { rental: rent(3, 10000), fashion: { colour: colour("White", "#fafafa"), material: "Lace and satin" } }, stock: 1, query: "white wedding gown lace" },
  { cat: "Jewellery Sets", name: "Kundan Bridal Set", text: "Necklace, earrings, tikka.", price: 2000, details: { rental: rent(3, 8000), fashion: { material: "Kundan, gold-plated" } }, stock: 2, query: "kundan bridal jewellery", featured: true },
  { cat: "Jewellery Sets", name: "Temple Jewellery Set", text: "Long haram and jhumkas.", price: 1800, details: { rental: rent(3, 7000), fashion: { material: "Gold-plated, temple design" } }, stock: 2, query: "temple jewellery necklace" },
], "portrait")
await banner(cosmetics.id, { title: "Rent your wedding look", subtitle: "Lehengas, silk sarees and jewellery for 3 days", buttonLabel: "See rentals", linkUrl: "/rent", query: "indian bride lehenga jewellery", file: "banner-rent-look", sortOrder: 0 })
await banner(cosmetics.id, { title: "Mega cosmetics offer", subtitle: "Up to 20% off foundation, primer and more", buttonLabel: "Shop now", linkUrl: "/menu", promoText: "UP TO 20% OFF", query: "makeup cosmetics flat lay", file: "banner-cosmetics-offer", sortOrder: 1 })
await banner(cosmetics.id, { title: "Book Rahema for your wedding", subtitle: "Bridal makeup at your venue", buttonLabel: "Book makeup", linkUrl: BASE("rahema-makeover"), query: "makeup artist bride", file: "banner-book-makeup", sortOrder: 2 })

if (credits.length) {
  const file = "docs/staging/rahema-photo-credits.md"
  // Files kept from an earlier run are not fetched again, so their lines are carried over from the last list.
  const earlier = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter((l) => l.startsWith("- ")) : []
  const lines = [...new Set([...earlier, ...credits])]
  writeFileSync(file, `# Photo and video credits: Rahema demo shops\n\nStock photos and videos for the rahema-makeover and rahema-cosmetics demo shops, from [Pexels](https://www.pexels.com), free to use under the Pexels licence. Sample pictures only, not Rahema's own work.\nWritten by scripts/seed-rahema-demo.ts.\n\n${lines.join("\n")}\n`)
  console.log(`credits: ${file}`)
}
console.log(`done: ${BASE("rahema-makeover")} and ${BASE("rahema-cosmetics")}`)
process.exit(0)

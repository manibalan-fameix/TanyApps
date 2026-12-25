// What a clothing shop (TanyRetail, business type "textile") tells customers about one piece: its colour and the other colours of
// the same style, the size chart, fit, material and care, and a list of specifications. Kept in the item's details data under
// "fashion", so no table changes. Plain data and pure helpers, safe in server and client code.
import { z } from "zod"

import { msg } from "../i18n/translate.ts"

export const MAX_SPECS = 12

/** The labels offered when an owner adds a specification. Any other label may be typed. */
export const SPEC_LABELS = [
  msg("Fabric"), msg("Fit"), msg("Pattern"), msg("Sleeve length"), msg("Collar"), msg("Neck"), msg("Length"), msg("Occasion"), msg("Closure"), msg("Rise"), msg("Wash care"), msg("Transparency"),
] as const

const line = (max: number) => z.string().trim().max(max)

export const fashionSchema = z.object({
  /** This piece's colour: a name customers read and a swatch. */
  colour: z
    .object({ name: line(30).min(1, "Name the colour, like Navy Blue."), hex: z.string().trim().regex(/^#[0-9a-f]{6}$/i, "Pick a colour for the swatch.") })
    .nullable()
    .default(null),
  /** Pieces that share this code are one style in different colours: each one's page offers the others. */
  styleCode: line(40).default(""),
  /** One of SIZE_CHARTS, or empty for no chart. */
  sizeChart: z.string().trim().max(30).default(""),
  /** "Regular fit", "Slim fit", "Oversized". */
  fit: line(40).default(""),
  /** How it fits a real person: "The model (height 6') wears size M." */
  sizeNote: line(120).default(""),
  material: line(80).default(""),
  care: line(120).default(""),
  specs: z.array(z.object({ label: line(30).min(1, "Name each specification."), value: line(60).min(1, "Fill in each specification.") })).max(MAX_SPECS, `Add at most ${MAX_SPECS} specifications.`).default([]),
  /** Sizes (labels of the item's sizes) that have run out. They stay on the page, crossed out. */
  soldOutSizes: z.array(line(30)).max(20).default([]),
  /** Virtual try-on: which part of the body this piece covers, or empty when customers cannot try it on. */
  tryOn: z.enum(["", "tops", "bottoms", "one-pieces"]).catch("").default(""),
})
export type FashionFacts = z.infer<typeof fashionSchema>
export type FashionDraft = z.input<typeof fashionSchema>

export function readFashion(stored: unknown): FashionFacts {
  const parsed = fashionSchema.safeParse(stored ?? {})
  return parsed.success ? parsed.data : fashionSchema.parse({})
}

/** Whether anything was filled in, so an empty section is not saved or shown. */
export const hasFashion = (f: FashionFacts) =>
  Boolean(f.colour || f.styleCode || f.sizeChart || f.fit || f.sizeNote || f.material || f.care || f.specs.length || f.soldOutSizes.length || f.tryOn)

/** The try-on choices an owner picks from, in FashionFields (backend, English only). */
export const TRY_ON_KINDS = [
  { value: "", label: "Off" },
  { value: "tops", label: "Top" },
  { value: "bottoms", label: "Bottom" },
  { value: "one-pieces", label: "Full outfit" },
] as const satisfies readonly { value: FashionFacts["tryOn"]; label: string }[]

// ---------- size charts ----------

/** Garment measurements in inches, one row per size. The page can show them in centimetres too. */
export type SizeChart = {
  key: string
  label: string
  columns: string[]
  rows: { size: string; values: number[] }[]
  /** How to take each measurement on the body or a garment that fits well. */
  howTo: { name: string; text: string }[]
}

const CHEST = { name: msg("Chest"), text: msg("Measure around the fullest part of the chest, under the arms, keeping the tape level.") }
const SHOULDER = { name: msg("Shoulder"), text: msg("Measure from the edge of one shoulder to the other, across the back.") }
const LENGTH_TOP = { name: msg("Length"), text: msg("Measure from the highest point of the shoulder down to the hem.") }
const WAIST = { name: msg("Waist"), text: msg("Measure around the natural waistline, where you usually wear your trousers.") }
const HIP = { name: msg("Hip"), text: msg("Measure around the fullest part of the hips, with your feet together.") }
const INSEAM = { name: msg("Inseam"), text: msg("Measure from the crotch seam down the inside of the leg to the hem.") }
const BUST = { name: msg("Bust"), text: msg("Measure around the fullest part of the bust, keeping the tape level.") }

const rows = (sizes: string[], values: number[][]) => sizes.map((size, i) => ({ size, values: values[i] }))

export const SIZE_CHARTS: SizeChart[] = [
  {
    key: "men-shirts",
    label: msg("Men's shirts"),
    columns: [msg("Chest"), msg("Length"), msg("Shoulder")],
    rows: rows(["S", "M", "L", "XL", "XXL"], [[38, 28.5, 17], [40, 29, 17.5], [42, 29.5, 18.2], [44, 30, 18.8], [46, 30.5, 19.5]]),
    howTo: [CHEST, LENGTH_TOP, SHOULDER],
  },
  {
    key: "men-tees",
    label: msg("Men's T-shirts"),
    columns: [msg("Chest"), msg("Length"), msg("Shoulder")],
    rows: rows(["S", "M", "L", "XL", "XXL"], [[38, 27, 16.5], [40, 28, 17], [42, 29, 17.5], [44, 30, 18], [46, 30.5, 18.5]]),
    howTo: [CHEST, LENGTH_TOP, SHOULDER],
  },
  {
    key: "men-oversized",
    label: msg("Oversized T-shirts"),
    columns: [msg("Chest"), msg("Length"), msg("Shoulder")],
    rows: rows(["S", "M", "L", "XL", "XXL"], [[42, 27.5, 20], [44, 28.5, 21], [46, 29.5, 22], [48, 30.5, 23], [50, 31, 24]]),
    howTo: [CHEST, LENGTH_TOP, SHOULDER],
  },
  {
    key: "men-bottoms",
    label: msg("Men's jeans and trousers"),
    columns: [msg("Waist"), msg("Hip"), msg("Inseam")],
    rows: rows(["28", "30", "32", "34", "36"], [[28, 36, 30], [30, 38, 30.5], [32, 40, 31], [34, 42, 31.5], [36, 44, 32]]),
    howTo: [WAIST, HIP, INSEAM],
  },
  {
    key: "women-tops",
    label: msg("Women's tops"),
    columns: [msg("Bust"), msg("Waist"), msg("Length")],
    rows: rows(["S", "M", "L", "XL"], [[34, 28, 22], [36, 30, 22.5], [38, 32, 23], [40, 34, 23.5]]),
    howTo: [BUST, WAIST, LENGTH_TOP],
  },
  {
    key: "women-kurtis",
    label: msg("Kurtis"),
    columns: [msg("Bust"), msg("Waist"), msg("Hip"), msg("Length")],
    rows: rows(["S", "M", "L", "XL"], [[36, 32, 40, 44], [38, 34, 42, 44], [40, 36, 44, 45], [42, 38, 46, 45]]),
    howTo: [BUST, WAIST, HIP, LENGTH_TOP],
  },
  {
    key: "women-bottoms",
    label: msg("Women's jeans and trousers"),
    columns: [msg("Waist"), msg("Hip"), msg("Inseam")],
    rows: rows(["26", "28", "30", "32", "S", "M", "L", "XL"], [[26, 35, 29], [28, 37, 29], [30, 39, 29.5], [32, 41, 29.5], [27, 36, 29], [29, 38, 29], [31, 40, 29.5], [33, 42, 29.5]]),
    howTo: [WAIST, HIP, INSEAM],
  },
]

export const getSizeChart = (key: string | null | undefined): SizeChart | null => SIZE_CHARTS.find((c) => c.key === key) ?? null

/** Inches to centimetres, to one decimal. */
export const toCm = (inches: number) => Math.round(inches * 25.4) / 10

/** A chart's rows for the sizes this piece comes in, in the piece's order. All rows when the piece has no sizes. */
export function chartRows(chart: SizeChart, sizes: string[]) {
  if (sizes.length === 0) return chart.rows
  const picked = sizes.flatMap((s) => chart.rows.find((r) => r.size.toLowerCase() === s.toLowerCase()) ?? [])
  return picked.length ? picked : chart.rows
}

// ---------- colours ----------

/** Colours offered in the owner's picker. Any other can be typed as a hex code. */
export const COLOUR_PRESETS: { name: string; hex: string }[] = [
  { name: "Black", hex: "#111111" }, { name: "White", hex: "#f8f8f6" }, { name: "Off White", hex: "#efe9dc" }, { name: "Grey", hex: "#8a8d91" },
  { name: "Navy Blue", hex: "#1f2a44" }, { name: "Sky Blue", hex: "#8ec5e8" }, { name: "Blue", hex: "#2f5fb3" }, { name: "Olive", hex: "#6b6b3a" },
  { name: "Green", hex: "#2e7d4f" }, { name: "Beige", hex: "#d9c6a5" }, { name: "Brown", hex: "#7a4e2d" }, { name: "Maroon", hex: "#6d1a2b" },
  { name: "Red", hex: "#c62828" }, { name: "Pink", hex: "#f2a7bd" }, { name: "Lavender", hex: "#b9a7e0" }, { name: "Mustard", hex: "#d4a017" },
]

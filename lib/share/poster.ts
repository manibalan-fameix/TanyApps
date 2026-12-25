// Draws a poster on a canvas, in the browser. The phone's own text engine shapes every language (Tamil included), the preview is
// exactly what gets shared, and nothing is stored or rendered on our servers.
//
// The colour values here are the poster's own: it is what customers see, not part of the Tany dashboard.
import { type CampaignContent, SIZES, type ToneKey } from "./campaign"

export type PosterItem = { name: string; price: string | null; was: string | null; photo: CanvasImageSource | null }

export type PosterData = {
  content: Pick<CampaignContent, "headline" | "subline" | "template" | "size" | "tone" | "showPrices" | "showQr">
  businessName: string
  /** The business's own theme colour and the text colour that reads on it. */
  brand: { primary: string; onPrimary: string }
  items: PosterItem[]
  /** The owner's own picture, or the first listing's. */
  hero: CanvasImageSource | null
  logo: CanvasImageSource | null
  offer: { code: string; text: string } | null
  qr: CanvasImageSource | null
  action: string
  /** The site's address as people would type it. */
  siteLabel: string
}

export type Palette = { background: string; text: string; muted: string; accent: string; onAccent: string; tile: string }

export function paletteFor(tone: ToneKey, brand: PosterData["brand"]): Palette {
  if (tone === "brand") return { background: brand.primary, text: brand.onPrimary, muted: brand.onPrimary, accent: brand.onPrimary, onAccent: brand.primary, tile: "rgba(127,127,127,0.22)" }
  const dark = tone === "dark"
  return {
    background: dark ? "#141414" : "#faf8f5",
    text: dark ? "#ffffff" : "#171717",
    muted: dark ? "#c9c9c9" : "#555555",
    accent: brand.primary,
    onAccent: brand.onPrimary,
    tile: dark ? "#262626" : "#ececec",
  }
}

const graphemes = (text: string): string[] =>
  typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment) : [...text]

/**
 * Breaks text into at most `maxLines` lines no wider than `width`. Words are kept whole where they fit; a longer word is split
 * between whole characters (so a Tamil vowel sign is never cut from its letter), and cut-off text ends with an ellipsis.
 */
export function wrapLines(measure: (s: string) => number, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ""
  const push = () => {
    if (line) lines.push(line)
    line = ""
  }
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next) <= width) {
      line = next
      continue
    }
    push()
    if (measure(word) <= width) {
      line = word
      continue
    }
    for (const g of graphemes(word)) {
      if (line && measure(line + g) > width) push()
      line += g
    }
  }
  push()
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  const last = graphemes(kept[maxLines - 1])
  while (last.length && measure(`${last.join("")}…`) > width) last.pop()
  kept[maxLines - 1] = `${last.join("").trimEnd()}…`
  return kept
}

const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Tamil", "Tamil Sangam MN", sans-serif`
const font = (size: number, weight = 400) => `${weight} ${size}px ${FONT}`
/** Taller than Latin text needs, so Tamil letters with signs above and below are not clipped or crowded. */
const LEADING = 1.32
const PAD = 64

type Ctx = CanvasRenderingContext2D

type TextOptions = { x: number; y: number; width: number; size: number; weight?: number; color: string; lines?: number; align?: CanvasTextAlign }

function layout(ctx: Ctx, text: string, o: TextOptions) {
  ctx.font = font(o.size, o.weight)
  return wrapLines((s) => ctx.measureText(s).width, text, o.width, o.lines ?? 1)
}

/** Draws text with its top at y and returns the height used. */
function write(ctx: Ctx, text: string, o: TextOptions): number {
  const lines = layout(ctx, text, o)
  ctx.fillStyle = o.color
  ctx.textAlign = o.align ?? "left"
  ctx.textBaseline = "middle"
  const x = o.align === "center" ? o.x + o.width / 2 : o.x
  lines.forEach((line, i) => ctx.fillText(line, x, o.y + o.size * LEADING * (i + 0.5)))
  return lines.length * o.size * LEADING
}

const heightOf = (ctx: Ctx, text: string, o: TextOptions) => (text.trim() ? layout(ctx, text, o).length * o.size * LEADING : 0)

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = color
  ctx.fill()
}

function sizeOf(image: CanvasImageSource): { w: number; h: number } {
  const i = image as { naturalWidth?: number; naturalHeight?: number; width: number; height: number }
  return { w: i.naturalWidth || i.width, h: i.naturalHeight || i.height }
}

/** Fills the box with the picture, cropping from the middle. */
function cover(ctx: Ctx, image: CanvasImageSource | null, x: number, y: number, w: number, h: number, r: number, empty: string) {
  box(ctx, x, y, w, h, r, empty)
  if (!image) return
  const { w: iw, h: ih } = sizeOf(image)
  if (!iw || !ih) return
  const scale = Math.max(w / iw, h / ih)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.clip()
  ctx.drawImage(image, (iw - w / scale) / 2, (ih - h / scale) / 2, w / scale, h / scale, x, y, w, h)
  ctx.restore()
}

const priceLine = (item: PosterItem) => (item.price ? (item.was ? `${item.price}  (was ${item.was})` : item.price) : "")

/** The offer as a ticket with a dashed edge. Returns its height. */
function offerHeight(offer: PosterData["offer"]) {
  return offer ? 150 : 0
}
function drawOffer(ctx: Ctx, offer: NonNullable<PosterData["offer"]>, y: number, width: number, p: Palette) {
  box(ctx, PAD, y, width, 150, 24, p.accent)
  ctx.save()
  ctx.setLineDash([16, 12])
  ctx.lineWidth = 3
  ctx.strokeStyle = p.onAccent
  ctx.beginPath()
  ctx.roundRect(PAD + 12, y + 12, width - 24, 126, 16)
  ctx.stroke()
  ctx.restore()
  write(ctx, offer.text, { x: PAD + 36, y: y + 22, width: width - 72, size: 34, weight: 600, color: p.onAccent, align: "center" })
  write(ctx, offer.code, { x: PAD + 36, y: y + 72, width: width - 72, size: 48, weight: 800, color: p.onAccent, align: "center" })
}

const FOOTER = 232

/** The bottom band every poster shares: who it is, where to go, and the code to scan. */
function drawFooter(ctx: Ctx, d: PosterData, y: number, W: number, p: Palette) {
  const qrSize = 176
  const showQr = d.content.showQr && d.qr
  let x = PAD
  if (d.logo) {
    cover(ctx, d.logo, PAD, y + 62, 104, 104, 24, "#ffffff")
    x = PAD + 128
  }
  const width = W - x - PAD - (showQr ? qrSize + 40 : 0)
  let at = y + 52
  at += write(ctx, d.businessName, { x, y: at, width, size: 42, weight: 700, color: p.text })
  at += write(ctx, d.action, { x, y: at, width, size: 30, color: p.muted })
  write(ctx, d.siteLabel, { x, y: at, width, size: 30, weight: 600, color: p.text })
  if (showQr) {
    const qx = W - PAD - qrSize
    box(ctx, qx, y + 28, qrSize, qrSize, 20, "#ffffff")
    ctx.drawImage(d.qr!, qx + 10, y + 38, qrSize - 20, qrSize - 20)
  }
}

/** Draws the whole poster, sizing the canvas to the chosen format. */
export function drawPoster(canvas: HTMLCanvasElement, d: PosterData) {
  const { width: W, height: H } = SIZES[d.content.size]
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const p = paletteFor(d.content.tone, d.brand)
  box(ctx, 0, 0, W, H, 0, p.background)
  // Status and Story screens cover the top and bottom with their own controls.
  const safe = d.content.size === "story" ? 150 : 0
  const inner = W - PAD * 2
  const footerTop = H - FOOTER - safe

  const head: TextOptions = { x: PAD, y: 0, width: inner, size: 80, weight: 800, color: p.text, lines: 2 }
  const sub: TextOptions = { x: PAD, y: 0, width: inner, size: 40, color: p.muted, lines: 2 }
  const offerSpace = d.offer ? offerHeight(d.offer) + 28 : 0

  if (d.content.template === "spotlight" && d.hero) {
    // The picture fills everything above the footer, with the words over a shade at its foot.
    cover(ctx, d.hero, 0, 0, W, footerTop, 0, p.tile)
    const only = d.items.length === 1 ? d.items[0] : null
    const price = only && d.content.showPrices ? priceLine(only) : ""
    const words = heightOf(ctx, d.content.headline, head) + heightOf(ctx, d.content.subline, sub) + (price ? 96 : 0) + offerSpace + 36
    const top = footerTop - words
    const shade = ctx.createLinearGradient(0, Math.max(0, top - 220), 0, footerTop)
    shade.addColorStop(0, "rgba(0,0,0,0)")
    shade.addColorStop(0.4, "rgba(0,0,0,0.65)")
    shade.addColorStop(1, "rgba(0,0,0,0.85)")
    ctx.fillStyle = shade
    ctx.fillRect(0, Math.max(0, top - 220), W, footerTop - Math.max(0, top - 220))
    let at = top
    at += write(ctx, d.content.headline, { ...head, y: at, color: "#ffffff" })
    if (d.content.subline.trim()) at += write(ctx, d.content.subline, { ...sub, y: at, color: "#f0f0f0" })
    if (price) {
      ctx.font = font(44, 800)
      const w = Math.min(inner, ctx.measureText(price).width + 56)
      box(ctx, PAD, at + 10, w, 76, 38, d.brand.primary)
      write(ctx, price, { x: PAD + 28, y: at + 19, width: w - 56, size: 44, weight: 800, color: d.brand.onPrimary })
      at += 96
    }
    if (d.offer) drawOffer(ctx, d.offer, at + 14, inner, p)
  } else {
    let at = safe + 56
    at += write(ctx, d.content.headline, { ...head, y: at, align: "center" })
    if (d.content.subline.trim()) at += write(ctx, d.content.subline, { ...sub, y: at + 4, align: "center" }) + 4
    at += 32
    const bottom = footerTop - offerSpace - 8
    const room = bottom - at

    if (d.content.template === "grid" && d.items.length > 1) {
      const shown = d.items.slice(0, 4)
      // Two items sit side by side on a square post and stack on taller ones.
      const cols = shown.length === 2 && d.content.size !== "square" ? 1 : 2
      const rows = Math.ceil(shown.length / cols)
      const gap = 24
      const tileW = (inner - gap * (cols - 1)) / cols
      const tileH = (room - gap * (rows - 1)) / rows
      const label = d.content.showPrices ? 108 : 64
      shown.forEach((item, i) => {
        // A lone third tile takes the whole row.
        const wide = cols === 2 && shown.length === 3 && i === 2
        const x = PAD + (i % cols) * (tileW + gap)
        const y = at + Math.floor(i / cols) * (tileH + gap)
        const w = wide ? inner : tileW
        cover(ctx, item.photo, x, y, w, Math.max(0, tileH - label), 28, p.tile)
        write(ctx, item.name, { x, y: y + tileH - label + 8, width: w, size: 32, weight: 600, color: p.text, align: "center" })
        if (d.content.showPrices) write(ctx, priceLine(item), { x, y: y + tileH - label + 56, width: w, size: 32, weight: 800, color: p.text, align: "center" })
      })
    } else if (d.hero) {
      const only = d.items.length === 1 ? d.items[0] : null
      const caption = only ? (d.content.showPrices && only.price ? 124 : 70) : 0
      cover(ctx, d.hero, PAD, at, inner, Math.max(0, room - caption), 40, p.tile)
      if (only) {
        let y = at + room - caption + 14
        y += write(ctx, only.name, { x: PAD, y, width: inner, size: 40, weight: 600, color: p.text, align: "center" })
        if (d.content.showPrices) write(ctx, priceLine(only), { x: PAD, y, width: inner, size: 44, weight: 800, color: p.text, align: "center" })
      }
    } else if (d.offer) {
      // No picture: the offer itself is the picture.
      const size = 150
      const y = at + Math.max(0, room / 2 - size)
      write(ctx, d.offer.text, { x: PAD, y, width: inner, size: 72, weight: 800, color: p.text, align: "center", lines: 3 })
    } else if (d.content.showQr && d.qr) {
      const side = Math.min(room, inner, 620)
      box(ctx, (W - side) / 2, at + (room - side) / 2, side, side, 40, "#ffffff")
      ctx.drawImage(d.qr, (W - side) / 2 + 32, at + (room - side) / 2 + 32, side - 64, side - 64)
    }
    if (d.offer) drawOffer(ctx, d.offer, footerTop - offerSpace + 8, inner, p)
  }

  box(ctx, 0, footerTop, W, H - footerTop, 0, p.background)
  drawFooter(ctx, d, footerTop, W, p)
}

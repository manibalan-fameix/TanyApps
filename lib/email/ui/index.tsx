/**
 * The building blocks every Tany email is made of. Modern and minimal: a light page, one white card, generous space, one colour (the
 * sender's), photos where they help. Mail apps ignore stylesheets, CSS variables, flexbox and grid, so everything is inline styles
 * and tables (Row/Column), and colours come from the theme tokens (Tany red, or the shop's own colour).
 *
 * Preview every template with `pnpm email:dev`. Templates live in lib/email/templates and only compose these pieces.
 */
import { Body, Column, Container, Head, Hr, Html, Img, Link, Preview, Row, Section, Text } from "@react-email/components"
import type { CSSProperties, ReactNode } from "react"

import { DEFAULT_THEME, readableOn } from "../../theme/tokens"

// ---------- tokens ----------

/** Who the email is from, as the reader sees it. */
export type EmailBrand = { name: string; logoUrl?: string | null; color?: string | null; url?: string | null }

export const C = { page: "#f4f4f5", card: "#ffffff", line: "#e9e9ec", soft: "#f7f7f8", text: "#18181b", body: "#3f3f46", muted: "#71717a", faint: "#a1a1aa" }
export const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
const WIDTH = 600
const PAD = 32

export const brandColor = (brand: EmailBrand) => (brand.color && /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : DEFAULT_THEME.primary)

/** A rupee amount, as written in India: ₹1,199 or ₹1,199.50. */
export const rupees = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`

// ---------- frame ----------

export type FooterInfo = {
  /** Why this person got the email, in one line. */
  reason: string
  /** The shop's address or Tany's, shown small. */
  address?: string
  links?: { label: string; href: string }[]
  /** Offers and newsletters only. Order and account emails go to everyone who ordered or signed up. */
  unsubscribeUrl?: string
}

export function EmailShell({ brand, preview, footer, children }: { brand: EmailBrand; preview: string; footer: FooterInfo; children: ReactNode }) {
  const tany = brand.name === "Tany"
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: C.page, fontFamily: FONT, margin: 0, padding: "40px 12px" }}>
        <Container style={{ maxWidth: WIDTH, margin: "0 auto" }}>
          <Section style={{ padding: "0 4px 24px" }}>
            <Link href={brand.url ?? undefined} style={{ textDecoration: "none" }}>
              {brand.logoUrl && tany ? (
                <Img src={brand.logoUrl} alt={brand.name} height={32} style={{ height: 32, width: "auto", border: 0 }} />
              ) : brand.logoUrl ? (
                // A shop's logo is often a small square: its name beside it says who this is from.
                <Row align="left" style={{ width: "auto" }}>
                  <Column style={{ width: 44, verticalAlign: "middle" }}>
                    <Img src={brand.logoUrl} alt="" width={36} height={36} style={{ width: 36, height: 36, borderRadius: 8, border: 0 }} />
                  </Column>
                  <Column style={{ verticalAlign: "middle" }}>
                    <Text style={{ fontSize: 16, fontWeight: 600, color: C.text, margin: 0, whiteSpace: "nowrap" }}>{brand.name}</Text>
                  </Column>
                </Row>
              ) : (
                <Text style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.01em", color: C.text, margin: 0 }}>{brand.name}</Text>
              )}
            </Link>
          </Section>
          <Section style={{ backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 12, overflow: "hidden" }}>{children}</Section>
          <Section style={{ padding: "24px 4px 0" }}>
            {footer.links?.length ? (
              <Text style={{ fontSize: 13, color: C.muted, margin: "0 0 10px" }}>
                {footer.links.map((l, i) => (
                  <span key={l.href}>
                    {i > 0 ? <span style={{ color: C.faint }}>{"  ·  "}</span> : null}
                    <Link href={l.href} style={{ color: C.muted, textDecoration: "underline" }}>
                      {l.label}
                    </Link>
                  </span>
                ))}
              </Text>
            ) : null}
            <Text style={{ fontSize: 12, lineHeight: "18px", color: C.faint, margin: "0 0 6px" }}>{footer.reason}</Text>
            {footer.address ? <Text style={{ fontSize: 12, lineHeight: "18px", color: C.faint, margin: "0 0 6px" }}>{footer.address}</Text> : null}
            {footer.unsubscribeUrl ? (
              <Text style={{ fontSize: 12, color: C.faint, margin: "0 0 6px" }}>
                <Link href={footer.unsubscribeUrl} style={{ color: C.faint, textDecoration: "underline" }}>
                  Unsubscribe
                </Link>{" "}
                from these emails.
              </Text>
            ) : null}
            <Text style={{ fontSize: 12, color: C.faint, margin: "12px 0 0" }}>{tany ? "Tany · Made in India" : `${brand.name} · Powered by Tany`}</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  )
}

/** The padded inside of the card. A card can hold a Hero first, then one or more Blocks. */
export function Block({ children, tint, tight }: { children: ReactNode; tint?: boolean; tight?: boolean }) {
  return <Section style={{ padding: tight ? `20px ${PAD}px` : `${PAD}px`, backgroundColor: tint ? C.soft : undefined }}>{children}</Section>
}

/** A full-width photo across the top of the card. */
export function Hero({ src, alt, height = 280 }: { src: string; alt: string; height?: number }) {
  return (
    <Frame height={height}>
      <Img src={src} alt={alt} width={WIDTH} style={{ display: "block", width: "100%", height: "auto", border: 0 }} />
    </Frame>
  )
}

/**
 * Crops a photo to one height without stretching it: the frame hides what overflows. (object-fit is ignored by Gmail, and image
 * resizing is not on for the CDN; when it is, pass right-sized URLs from lib/media/url.ts and this still holds.)
 */
function Frame({ height, radius = 0, children }: { height: number; radius?: number; children: ReactNode }) {
  return <div style={{ height, maxHeight: height, overflow: "hidden", borderRadius: radius, backgroundColor: C.soft }}>{children}</div>
}

export function Divider() {
  return <Hr style={{ borderColor: C.line, borderTopWidth: 1, margin: 0 }} />
}

// ---------- type ----------

/** A small label above a title: "Order confirmed", "Weekly summary". */
export function Eyebrow({ brand, children }: { brand: EmailBrand; children: ReactNode }) {
  return <Text style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: brandColor(brand), margin: "0 0 10px" }}>{children}</Text>
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={{ fontSize: 24, lineHeight: "32px", fontWeight: 700, letterSpacing: "-0.01em", color: C.text, margin: "0 0 12px" }}>{children}</Text>
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text style={{ fontSize: 16, lineHeight: "24px", fontWeight: 600, color: C.text, margin: "0 0 12px" }}>{children}</Text>
}

export function Para({ children, muted, small, style }: { children: ReactNode; muted?: boolean; small?: boolean; style?: CSSProperties }) {
  return <Text style={{ fontSize: small ? 13 : 15, lineHeight: small ? "20px" : "24px", color: muted ? C.muted : C.body, margin: "0 0 16px", ...style }}>{children}</Text>
}

// ---------- actions ----------

/** The one main action. A styled link, so it works in every mail app, Outlook included. */
export function Button({ brand, href, children, full, spaced }: { brand: EmailBrand; href: string; children: ReactNode; full?: boolean; spaced?: boolean }) {
  const bg = brandColor(brand)
  return (
    <Section style={{ margin: spaced ? "24px 0 0" : "8px 0 8px" }}>
      <Link
        href={href}
        style={{
          backgroundColor: bg,
          color: readableOn(bg),
          borderRadius: 8,
          padding: "13px 22px",
          fontSize: 15,
          fontWeight: 600,
          textDecoration: "none",
          display: full ? "block" : "inline-block",
          textAlign: "center",
        }}
      >
        {children}
      </Link>
    </Section>
  )
}

export function TextLink({ brand, href, children }: { brand: EmailBrand; href: string; children: ReactNode }) {
  return (
    <Link href={href} style={{ color: brandColor(brand), fontWeight: 600, textDecoration: "none" }}>
      {children}
    </Link>
  )
}

// ---------- facts ----------

/** Label and value pairs: order number, date, payment. Two per row on wide screens. */
export function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  const rows: { label: string; value: ReactNode }[][] = []
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2))
  return (
    <>
      {rows.map((pair, r) => (
        <Row key={r} style={{ marginBottom: r === rows.length - 1 ? 0 : 16 }}>
          {pair.map((f) => (
            <Column key={f.label} style={{ width: "50%", verticalAlign: "top", paddingRight: 12 }}>
              <Text style={{ fontSize: 12, color: C.muted, margin: "0 0 2px" }}>{f.label}</Text>
              <Text style={{ fontSize: 14, lineHeight: "20px", fontWeight: 500, color: C.text, margin: 0 }}>{f.value}</Text>
            </Column>
          ))}
          {pair.length === 1 ? <Column style={{ width: "50%" }} /> : null}
        </Row>
      ))}
    </>
  )
}

// ---------- items and money ----------

export type LineItem = { name: string; detail?: string; quantity: number; price: number; imageUrl?: string | null }

/** Products with a photo, what was chosen (size, colour) and the line price. `asList` shows each price as given, without "Qty". */
export function Items({ items, asList }: { items: LineItem[]; asList?: boolean }) {
  return (
    <>
      {items.map((item, i) => (
        <Row key={`${item.name}-${i}`} style={{ marginBottom: i === items.length - 1 ? 0 : 16 }}>
          <Column style={{ width: 64, verticalAlign: "top" }}>
            {item.imageUrl ? (
              <Img src={item.imageUrl} alt="" width={56} height={56} style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover", border: `1px solid ${C.line}` }} />
            ) : (
              <div style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: C.soft, border: `1px solid ${C.line}` }} />
            )}
          </Column>
          <Column style={{ verticalAlign: "top", paddingLeft: 12 }}>
            <Text style={{ fontSize: 14, lineHeight: "20px", fontWeight: 500, color: C.text, margin: "2px 0 2px" }}>{item.name}</Text>
            <Text style={{ fontSize: 13, lineHeight: "18px", color: C.muted, margin: 0 }}>
              {[item.detail, asList ? null : `Qty ${item.quantity}`].filter(Boolean).join(" · ")}
            </Text>
          </Column>
          <Column style={{ width: 90, verticalAlign: "top", textAlign: "right" }}>
            <Text style={{ fontSize: 14, fontWeight: 500, color: C.text, margin: "2px 0 0" }}>{rupees(asList ? item.price : item.price * item.quantity)}</Text>
          </Column>
        </Row>
      ))}
    </>
  )
}

export type TotalLine = { label: string; amount: number; negative?: boolean }

/** Subtotal, delivery, discount, GST, then the total in bold. */
export function Totals({ lines, total, totalLabel = "Total", note }: { lines: TotalLine[]; total: number; totalLabel?: string; note?: string }) {
  const line = (label: string, value: string, strong?: boolean) => (
    <Row key={label} style={{ marginBottom: strong ? 0 : 8 }}>
      <Column>
        <Text style={{ fontSize: strong ? 16 : 14, fontWeight: strong ? 700 : 400, color: strong ? C.text : C.muted, margin: 0 }}>{label}</Text>
      </Column>
      <Column style={{ textAlign: "right" }}>
        <Text style={{ fontSize: strong ? 16 : 14, fontWeight: strong ? 700 : 400, color: strong ? C.text : C.body, margin: 0 }}>{value}</Text>
      </Column>
    </Row>
  )
  return (
    <>
      {lines.map((l) => line(l.label, `${l.negative ? "−" : ""}${rupees(l.amount)}`))}
      <Hr style={{ borderColor: C.line, margin: "12px 0" }} />
      {line(totalLabel, rupees(total), true)}
      {note ? <Text style={{ fontSize: 12, color: C.muted, margin: "6px 0 0", textAlign: "right" }}>{note}</Text> : null}
    </>
  )
}

// ---------- progress ----------

/** Where an order is: Placed, Packed, Shipped, Delivered. Steps up to `current` are filled in the brand colour. */
export function Tracker({ brand, steps, current }: { brand: EmailBrand; steps: string[]; current: number }) {
  const on = brandColor(brand)
  const width = `${Math.floor(100 / steps.length)}%`
  return (
    <Row>
      {steps.map((s, i) => (
        <Column key={s} style={{ width, verticalAlign: "top", paddingRight: i === steps.length - 1 ? 0 : 6 }}>
          <div style={{ height: 4, borderRadius: 4, backgroundColor: i <= current ? on : C.line }} />
          <Text style={{ fontSize: 12, lineHeight: "16px", fontWeight: i === current ? 600 : 400, color: i <= current ? C.text : C.faint, margin: "8px 0 0" }}>{s}</Text>
        </Column>
      ))}
    </Row>
  )
}

/** Numbered next steps, each with a short line of help. */
export function Steps({ brand, steps }: { brand: EmailBrand; steps: { title: string; text: string; href?: string; done?: boolean }[] }) {
  const on = brandColor(brand)
  return (
    <>
      {steps.map((s, i) => (
        <Row key={s.title} style={{ marginBottom: i === steps.length - 1 ? 0 : 18 }}>
          <Column style={{ width: 40, verticalAlign: "top" }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: s.done ? on : C.soft,
                border: s.done ? `1px solid ${on}` : `1px solid ${C.line}`,
                color: s.done ? readableOn(on) : C.text,
                fontSize: 13,
                fontWeight: 600,
                lineHeight: "28px",
                textAlign: "center",
              }}
            >
              {s.done ? "✓" : i + 1}
            </div>
          </Column>
          <Column style={{ verticalAlign: "top" }}>
            <Text style={{ fontSize: 15, lineHeight: "22px", fontWeight: 600, color: C.text, margin: "2px 0 2px" }}>
              {s.href ? (
                <Link href={s.href} style={{ color: C.text, textDecoration: "none" }}>
                  {s.title} <span style={{ color: on }}>→</span>
                </Link>
              ) : (
                s.title
              )}
            </Text>
            <Text style={{ fontSize: 14, lineHeight: "21px", color: C.muted, margin: 0 }}>{s.text}</Text>
          </Column>
        </Row>
      ))}
    </>
  )
}

// ---------- numbers ----------

/** Big figures, two to a row, each with an optional change against last time ("+12%"). */
export function Stats({ brand, stats }: { brand: EmailBrand; stats: { label: string; value: string; change?: string }[] }) {
  const rows: (typeof stats)[] = []
  for (let i = 0; i < stats.length; i += 2) rows.push(stats.slice(i, i + 2))
  return (
    <>
      {rows.map((pair, r) => (
        <Row key={r} style={{ marginBottom: r === rows.length - 1 ? 0 : 12 }}>
          {pair.map((s, i) => (
            <Column key={s.label} style={{ width: "50%", verticalAlign: "top", paddingLeft: i === 1 ? 6 : 0, paddingRight: i === 0 ? 6 : 0 }}>
              <div style={{ backgroundColor: C.soft, borderRadius: 8, padding: "16px 16px" }}>
                <Text style={{ fontSize: 12, color: C.muted, margin: "0 0 4px" }}>{s.label}</Text>
                <Text style={{ fontSize: 24, lineHeight: "30px", fontWeight: 700, color: C.text, margin: 0 }}>{s.value}</Text>
                {s.change ? (
                  <Text style={{ fontSize: 12, fontWeight: 600, color: s.change.startsWith("-") ? C.muted : brandColor(brand), margin: "4px 0 0" }}>
                    {s.change} vs last week
                  </Text>
                ) : null}
              </div>
            </Column>
          ))}
        </Row>
      ))}
    </>
  )
}

// ---------- notes ----------

/** A quiet tinted box for one thing to notice: a delivery note, a warning, a code. */
export function Callout({ brand, children, strong }: { brand: EmailBrand; children: ReactNode; strong?: boolean }) {
  return (
    <Section style={{ backgroundColor: C.soft, borderLeft: `3px solid ${strong ? brandColor(brand) : C.line}`, borderRadius: 6, padding: "14px 16px", margin: "0 0 20px" }}>
      <Text style={{ fontSize: 14, lineHeight: "21px", color: C.body, margin: 0 }}>{children}</Text>
    </Section>
  )
}

/** A small rounded tag: "Paid", "Cash on delivery". */
export function Tag({ children }: { children: ReactNode }) {
  return <span style={{ display: "inline-block", backgroundColor: C.soft, border: `1px solid ${C.line}`, borderRadius: 6, padding: "2px 8px", fontSize: 12, fontWeight: 500, color: C.body }}>{children}</span>
}

// ---------- products ----------

export type ProductCard = { name: string; price: number; compareAt?: number | null; imageUrl: string; href: string }

/** Products two to a row: photo, name, price (with the old price struck out). */
export function ProductGrid({ products }: { products: ProductCard[] }) {
  const rows: ProductCard[][] = []
  for (let i = 0; i < products.length; i += 2) rows.push(products.slice(i, i + 2))
  return (
    <>
      {rows.map((pair, r) => (
        <Row key={r} style={{ marginBottom: r === rows.length - 1 ? 0 : 20 }}>
          {pair.map((p, i) => (
            <Column key={p.href} style={{ width: "50%", verticalAlign: "top", paddingLeft: i === 1 ? 8 : 0, paddingRight: i === 0 ? 8 : 0 }}>
              <Link href={p.href} style={{ textDecoration: "none" }}>
                <Frame height={300} radius={8}>
                  <Img src={p.imageUrl} alt={p.name} width={260} style={{ width: "100%", height: "auto", display: "block", border: 0 }} />
                </Frame>
                <Text style={{ fontSize: 14, lineHeight: "20px", fontWeight: 500, color: C.text, margin: "10px 0 2px" }}>{p.name}</Text>
                <Text style={{ fontSize: 14, color: C.text, margin: 0 }}>
                  <strong>{rupees(p.price)}</strong>
                  {p.compareAt && p.compareAt > p.price ? <span style={{ color: C.faint, textDecoration: "line-through", marginLeft: 6 }}>{rupees(p.compareAt)}</span> : null}
                </Text>
              </Link>
            </Column>
          ))}
          {pair.length === 1 ? <Column style={{ width: "50%" }} /> : null}
        </Row>
      ))}
    </>
  )
}

/** Five tappable stars, each opening the review page with that rating chosen. */
export function StarRating({ brand, href }: { brand: EmailBrand; href: (stars: number) => string }) {
  return (
    <Text style={{ margin: "4px 0 8px", fontSize: 0 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Link key={n} href={href(n)} style={{ fontSize: 32, lineHeight: "36px", color: brandColor(brand), textDecoration: "none", marginRight: 6 }}>
          ★
        </Link>
      ))}
    </Text>
  )
}

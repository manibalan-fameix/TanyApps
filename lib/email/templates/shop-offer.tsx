import { PRODUCTS, SHOP, SHOP_ADDRESS } from "../preview-data"
import { Section, Text } from "@react-email/components"

import { Block, Button, C, Divider, type EmailBrand, EmailShell, Eyebrow, Hero, Para, ProductGrid, type ProductCard, Title } from "../ui"

export type ShopOfferProps = {
  brand: EmailBrand
  heroUrl: string
  eyebrow: string
  title: string
  text: string
  cta: { label: string; href: string }
  coupon?: { code: string; terms: string } | null
  products: ProductCard[]
  shopAddress: string
  unsubscribeUrl: string
}

export const subject = (p: ShopOfferProps) => `${p.title} at ${p.brand.name}`

/** A shop → customers who agreed to offers. The only kind here that needs that consent, and it always carries Unsubscribe. */
export default function ShopOffer(p: ShopOfferProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={p.text}
      footer={{ reason: `You’re getting this because you asked ${p.brand.name} for offers.`, address: p.shopAddress, unsubscribeUrl: p.unsubscribeUrl }}
    >
      <Hero src={p.heroUrl} alt={p.title} height={320} />
      <Block>
        <Eyebrow brand={p.brand}>{p.eyebrow}</Eyebrow>
        <Title>{p.title}</Title>
        <Para>{p.text}</Para>
        {p.coupon ? (
          <Section style={{ border: `1px dashed ${C.faint}`, borderRadius: 8, padding: "14px 16px", margin: "4px 0 20px", textAlign: "center" }}>
            <Text style={{ fontSize: 12, color: C.muted, margin: "0 0 4px" }}>Use code at checkout</Text>
            <Text style={{ fontSize: 22, fontWeight: 700, letterSpacing: "0.12em", color: C.text, margin: "0 0 4px" }}>{p.coupon.code}</Text>
            <Text style={{ fontSize: 12, color: C.muted, margin: 0 }}>{p.coupon.terms}</Text>
          </Section>
        ) : null}
        <Button brand={p.brand} href={p.cta.href}>
          {p.cta.label}
        </Button>
      </Block>
      {p.products.length ? (
        <>
          <Divider />
          <Block>
            <ProductGrid products={p.products.slice(0, 4)} />
          </Block>
        </>
      ) : null}
    </EmailShell>
  )
}

ShopOffer.PreviewProps = {
  brand: SHOP,
  heroUrl: "https://cdn.tanystaging.in/dealers/hotspot-demo/products/blue-tartan-overshirt-1-pexels.jpg",
  eyebrow: "Winter edit",
  title: "Up to 30% off new arrivals",
  text: "Overshirts, wide-leg denim and easy co-ords, just in for the cool evenings. Ends Sunday.",
  cta: { label: "Shop the edit", href: `${SHOP.url}/c/winter` },
  coupon: { code: "WINTER10", terms: "Extra 10% off orders above ₹1,499. Till 31 Dec." },
  products: PRODUCTS,
  shopAddress: SHOP_ADDRESS,
  unsubscribeUrl: `${SHOP.url}/email/unsubscribe/example`,
} satisfies ShopOfferProps

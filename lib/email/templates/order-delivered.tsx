import { ORDER, PRODUCTS, SHOP, SHOP_ADDRESS } from "../preview-data"
import { Block, Divider, type EmailBrand, EmailShell, Eyebrow, Heading, Para, ProductGrid, type ProductCard, StarRating, TextLink, Title, Tracker } from "../ui"
import { ORDER_STEPS } from "./order-confirmed"

export type OrderDeliveredProps = {
  brand: EmailBrand
  customerName?: string | null
  order: { code: string; url: string }
  /** Opens the review page with that many stars chosen. */
  reviewUrl: string
  returnsUrl?: string | null
  /** "You may also like", up to four. */
  products: ProductCard[]
  shopAddress: string
  contactUrl: string
}

export const subject = (p: OrderDeliveredProps) => `Delivered: order #${p.order.code}. How did we do?`

/** A shop → its customer, once the order is delivered: asks for a rating and shows a few more products. */
export default function OrderDelivered(p: OrderDeliveredProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview="Your order has arrived. Tap a star to tell us how it went."
      footer={{
        reason: `You’re getting this because you ordered from ${p.brand.name}. Reply to this email to reach the shop.`,
        address: p.shopAddress,
        links: [{ label: "Contact shop", href: p.contactUrl }],
      }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Delivered</Eyebrow>
        <Title>{p.customerName ? `Enjoy, ${p.customerName}!` : "Enjoy your order!"}</Title>
        <Para style={{ margin: "0 0 24px" }}>Order #{p.order.code} has been delivered. We hope you love it.</Para>
        <Tracker brand={p.brand} steps={ORDER_STEPS} current={3} />
      </Block>
      <Divider />
      <Block tint>
        <Heading>How was your order?</Heading>
        <StarRating brand={p.brand} href={(n) => `${p.reviewUrl}?stars=${n}`} />
        <Para small muted style={{ margin: 0 }}>
          It takes ten seconds and helps {p.brand.name} a lot.
          {p.returnsUrl ? (
            <>
              {" "}
              Something not right?{" "}
              <TextLink brand={p.brand} href={p.returnsUrl}>
                Start a return
              </TextLink>
            </>
          ) : null}
        </Para>
      </Block>
      {p.products.length ? (
        <>
          <Divider />
          <Block>
            <Heading>You may also like</Heading>
            <ProductGrid products={p.products.slice(0, 4)} />
          </Block>
        </>
      ) : null}
    </EmailShell>
  )
}

OrderDelivered.PreviewProps = {
  brand: SHOP,
  customerName: "Priya",
  order: ORDER,
  reviewUrl: `${ORDER.url}/review`,
  returnsUrl: `${ORDER.url}/return`,
  products: PRODUCTS.slice(0, 2),
  shopAddress: SHOP_ADDRESS,
  contactUrl: "https://wa.me/919443411709",
} satisfies OrderDeliveredProps

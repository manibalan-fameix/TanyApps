/**
 * Turns a template and its values into a finished email: subject, HTML and plain text (made from the same HTML, so the two never
 * disagree). The provider only ever sees this result, so the same templates work with any provider.
 */
import { render } from "@react-email/render"
import { createElement, type FunctionComponent } from "react"

import * as bookingConfirmed from "./templates/booking-confirmed"
import * as newOrderAlert from "./templates/new-order-alert"
import * as orderConfirmed from "./templates/order-confirmed"
import * as orderDelivered from "./templates/order-delivered"
import * as orderShipped from "./templates/order-shipped"
import * as paymentFailed from "./templates/payment-failed"
import * as refundIssued from "./templates/refund-issued"
import * as shopOffer from "./templates/shop-offer"
import * as subscriptionReceipt from "./templates/subscription-receipt"
import * as teamInvite from "./templates/team-invite"
import * as testEmail from "./templates/test-email"
import * as trialEnding from "./templates/trial-ending"
import * as vendorWelcome from "./templates/vendor-welcome"
import * as weeklySummary from "./templates/weekly-summary"
import * as whatsNew from "./templates/whats-new"

type Module<P> = { default: FunctionComponent<P> & { PreviewProps: P }; subject: (p: P) => string }

/** Every template, by the name the outbox stores. "from" says whose mail it is: Tany's own, or a shop's to its customers. */
export const TEMPLATES = {
  // Tany → people who run shops
  "vendor-welcome": { from: "tany", module: vendorWelcome },
  "team-invite": { from: "tany", module: teamInvite },
  "new-order-alert": { from: "tany", module: newOrderAlert },
  "weekly-summary": { from: "tany", module: weeklySummary },
  "trial-ending": { from: "tany", module: trialEnding },
  "subscription-receipt": { from: "tany", module: subscriptionReceipt },
  "payment-failed": { from: "tany", module: paymentFailed },
  "whats-new": { from: "tany", module: whatsNew },
  // A shop → its customers
  "order-confirmed": { from: "shop", module: orderConfirmed },
  "order-shipped": { from: "shop", module: orderShipped },
  "order-delivered": { from: "shop", module: orderDelivered },
  "refund-issued": { from: "shop", module: refundIssued },
  "booking-confirmed": { from: "shop", module: bookingConfirmed },
  "shop-offer": { from: "shop", module: shopOffer },
  test: { from: "tany", module: testEmail },
} as const

export type TemplateKey = keyof typeof TEMPLATES
export type TemplateProps<K extends TemplateKey> = Parameters<(typeof TEMPLATES)[K]["module"]["subject"]>[0]

export const isTemplateKey = (key: string): key is TemplateKey => Object.hasOwn(TEMPLATES, key)

export type RenderedEmail = { subject: string; html: string; text: string }

export async function renderEmail<K extends TemplateKey>(key: K, props: TemplateProps<K>): Promise<RenderedEmail> {
  const mod = TEMPLATES[key].module as unknown as Module<TemplateProps<K>>
  const element = createElement(mod.default as FunctionComponent<object>, props as object)
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })])
  return { subject: mod.subject(props).replace(/[\r\n]+/g, " ").slice(0, 200), html, text }
}

/** A template with its sample values, for previews and tests. */
export const previewProps = <K extends TemplateKey>(key: K): TemplateProps<K> => (TEMPLATES[key].module.default as unknown as { PreviewProps: TemplateProps<K> }).PreviewProps

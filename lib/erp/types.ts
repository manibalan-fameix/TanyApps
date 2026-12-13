import type { ErpConnectionSettings } from "../db/schema/erp"

/** One item as an ERP describes it, already in Tany's units: whole rupees, whole units of stock. */
export type ErpItem = {
  /** The ERP's own id for the item. Stable across renames. */
  externalId: string
  /** Item code / SKU the shop uses at the counter. */
  code: string
  name: string
  price?: number | null
  mrp?: number | null
  /** Units on hand in the chosen warehouse. Null or undefined means the ERP does not track stock for it. */
  stock?: number | null
  barcode?: string
  hsn?: string
  gst?: number
  unit?: string
  /** False when the ERP marks the item inactive or disabled. */
  active?: boolean
  /** The ERP's group for the item (a Tally stock group, a report's group heading). A new product goes into the category of this name. */
  group?: string
}

export type PullPage = {
  items: ErpItem[]
  /** Where the next page starts, or null when the whole catalogue has been read. */
  next: string | null
  /** Kept between full reads and handed back to the next one, like a fingerprint of a file. */
  memo?: string
  /** True when the ERP says nothing changed since `memo`; nothing is applied. */
  unchanged?: boolean
}

export type ErpOrderLine = { externalId: string; code: string; name: string; qty: number; price: number }

/** What an online order becomes in the ERP. Customer details are the shop's own and go only to the shop's own ERP. */
export type ErpOrder = {
  orderId: string
  /** Tany's order code: sent as the ERP's reference number, which is how a retry finds an order already posted. */
  code: string
  createdAt: Date
  customerName: string
  customerPhone: string
  address: string | null
  fulfilment: string
  lines: ErpOrderLine[]
  deliveryFee: number
  discount: number
  total: number
  /** Line prices include GST (a shop's order): the ERP should treat its rates as tax-inclusive. */
  pricesIncludeGst: boolean
  paymentMethod: string
  paymentStatus: string
}

export type PostedOrder = { externalId: string; number: string }

export type Credentials = Record<string, string>

/** What an adapter is handed. `saveCredentials` stores refreshed tokens (Zoho) under the shop's key. */
export type AdapterContext = {
  dealerId: string
  credentials: Credentials
  settings: ErpConnectionSettings
  saveCredentials(next: Credentials): Promise<void>
}

export type TestResult = {
  /** What the owner will recognise: organisation or site name. */
  accountLabel: string
  /** Settings the adapter worked out while testing, like the customer that online orders are booked against. */
  settings?: Partial<ErpConnectionSettings>
  /** A few warehouses to choose from, when the ERP has more than one. */
  warehouses?: { id: string; name: string }[]
}

export type ErpAdapter = {
  test(ctx: AdapterContext): Promise<TestResult>
  /** `page` is where to continue this read (null starts a new one); `memo` is what the last finished read left. */
  pull(ctx: AdapterContext, page: string | null, memo: string | null): Promise<PullPage>
  /** Finds an order already posted with this reference, so a retry never posts twice. */
  findOrder?(ctx: AdapterContext, code: string): Promise<PostedOrder | null>
  pushOrder?(ctx: AdapterContext, order: ErpOrder): Promise<PostedOrder>
  cancelOrder?(ctx: AdapterContext, posted: PostedOrder): Promise<void>
}

/** An error whose message is safe to show the shop owner: no secrets, no stack, no raw response body. */
export class ErpError extends Error {
  constructor(
    message: string,
    /** auth: keys wrong or revoked; the connection needs the owner. temporary: try again later. data: this record only. */
    readonly kind: "auth" | "temporary" | "data" = "temporary",
  ) {
    super(message)
    this.name = "ErpError"
  }
}

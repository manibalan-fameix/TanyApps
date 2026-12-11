import { z } from "zod"

/** Every ERP and billing software the settings screen offers. Phase 1 connects the `live` ones; the rest show how they will. */
export const ERP_PROVIDERS = [
  "tally",
  "zoho_books",
  "zoho_inventory",
  "busy",
  "marg",
  "desktop_file",
  "gofrugal",
  "erpnext",
  "odoo",
  "sap_b1",
  "business_central",
  "netsuite",
  "ginesys",
  "vyapar",
  "feed",
  "tany_api",
] as const

export type ErpProvider = (typeof ERP_PROVIDERS)[number]

/** Software on the shop's own computer, connected through Tany Connect: it sends updates and fetches orders itself. */
export const AGENT_PROVIDERS = ["tally", "busy", "marg", "desktop_file"] as const satisfies readonly ErpProvider[]
export type AgentProvider = (typeof AGENT_PROVIDERS)[number]
export const isAgentProvider = (provider: string): provider is AgentProvider => (AGENT_PROVIDERS as readonly string[]).includes(provider)

/**
 * How Tany Connect reads the software. tally: Tally's own connection on the computer (stock in, bills out). folder: the
 * newest Excel or CSV stock report the software saves into a folder (stock in only).
 */
export type AgentReader = "tally" | "folder"
export const agentReader = (provider: AgentProvider): AgentReader => (provider === "tally" ? "tally" : "folder")

export type ErpField = {
  key: string
  label: string
  secret?: boolean
  placeholder?: string
  help?: string
  optional?: boolean
  /** A link field: checked as public https before saving. */
  url?: boolean
}

export type ErpRoute = "cloud" | "desktop" | "link"

export type ErpProfile = {
  label: string
  /** Initials for the logo tile. */
  mark: string
  /** One line under the name. */
  blurb: string
  route: ErpRoute
  /** live: connect now. soon: coming in a later phase (the card says so and offers the link route meanwhile). */
  availability: "live" | "soon"
  fields: ErpField[]
  /** The field that names the account to the owner (never a secret). */
  labelField?: string
  /** Sign in with the ERP (OAuth) instead of, or as well as, pasting keys. */
  oauth?: "zoho"
  /** What the connection can do. */
  pullsItems: boolean
  pushesOrders: boolean
  /** The ERP can call Tany's webhook link when an item or stock changes. */
  webhooks: boolean
  /** Steps shown in the connect sheet. */
  steps: string[]
}

const ZOHO_FIELDS: ErpField[] = [
  { key: "clientId", label: "Client ID", placeholder: "1000.XXXXXXXX", help: "From api-console.zoho.in → Self Client" },
  { key: "clientSecret", label: "Client secret", secret: true },
  { key: "refreshToken", label: "Refresh token", secret: true, help: "Generate a code with the scopes below, then exchange it for a refresh token." },
  { key: "organizationId", label: "Organisation ID", optional: true, help: "Leave empty to use your first organisation." },
]

/** Connect steps for software Tany Connect reads through an export folder. */
function folderSteps(name: string): string[] {
  return [
    "On the computer where " + name + " runs, open this page and download Tany Connect.",
    "Open the file. Your browser opens Tanyverse: check the code matches and press Approve.",
    "In " + name + ", save your stock report (item name or code, stock, price) as Excel or CSV into the folder Tanyverse shows. Saving it again, by hand or on a schedule, updates your online shop within a minute.",
  ]
}

export const ERP_PROFILES: Record<ErpProvider, ErpProfile> = {
  tally: {
    label: "TallyPrime",
    mark: "T",
    blurb: "India's most used accounting software. Runs on your shop PC.",
    route: "desktop",
    availability: "live",
    fields: [],
    pullsItems: true,
    pushesOrders: true,
    webhooks: false,
    steps: [
      "On the computer where Tally runs, open this page and download Tany Connect.",
      "Open the file. Your browser opens Tanyverse: check the code matches and press Approve.",
      "Tany Connect finds Tally and your company by itself. Choose where online sales are booked, and you are done.",
    ],
  },
  zoho_books: {
    label: "Zoho Books",
    mark: "ZB",
    blurb: "Online GST accounting. Items, prices and sales orders.",
    route: "cloud",
    availability: "live",
    fields: ZOHO_FIELDS,
    oauth: "zoho",
    pullsItems: true,
    pushesOrders: true,
    webhooks: true,
    steps: [
      "Use \"Sign in with Zoho\", or open api-console.zoho.in, add a Self Client and paste its keys here.",
      "Scopes for a Self Client: ZohoBooks.settings.READ,ZohoBooks.contacts.ALL,ZohoBooks.salesorders.ALL,ZohoBooks.invoices.ALL",
      "For instant updates, add Tanyverse's webhook link to a Zoho workflow rule on Items.",
    ],
  },
  zoho_inventory: {
    label: "Zoho Inventory",
    mark: "ZI",
    blurb: "Stock in every warehouse, sales orders and packages.",
    route: "cloud",
    availability: "live",
    fields: ZOHO_FIELDS,
    oauth: "zoho",
    pullsItems: true,
    pushesOrders: true,
    webhooks: true,
    steps: [
      "Use \"Sign in with Zoho\", or open api-console.zoho.in, add a Self Client and paste its keys here.",
      "Scopes for a Self Client: ZohoInventory.settings.READ,ZohoInventory.items.READ,ZohoInventory.contacts.ALL,ZohoInventory.salesorders.ALL,ZohoInventory.invoices.ALL",
      "For instant updates, add Tanyverse's webhook link to a Zoho workflow rule on Items.",
    ],
  },
  busy: {
    label: "Busy",
    mark: "B",
    blurb: "Desktop accounting and inventory. Runs on your shop PC.",
    route: "desktop",
    availability: "live",
    fields: [],
    pullsItems: true,
    pushesOrders: false,
    webhooks: false,
    steps: folderSteps("Busy"),
  },
  marg: {
    label: "Marg ERP 9+",
    mark: "M",
    blurb: "Pharmacy, FMCG and retail billing. Runs on your shop PC.",
    route: "desktop",
    availability: "live",
    fields: [],
    pullsItems: true,
    pushesOrders: false,
    webhooks: false,
    steps: folderSteps("Marg"),
  },
  desktop_file: {
    label: "Other software on your PC",
    mark: "PC",
    blurb: "Any billing software that can save a stock report as Excel or CSV.",
    route: "desktop",
    availability: "live",
    fields: [],
    pullsItems: true,
    pushesOrders: false,
    webhooks: false,
    steps: folderSteps("your billing software"),
  },
  gofrugal: {
    label: "GoFrugal",
    mark: "GF",
    blurb: "Retail POS and ERP. Connects with the key GoFrugal issues.",
    route: "cloud",
    availability: "soon",
    fields: [],
    pullsItems: true,
    pushesOrders: true,
    webhooks: false,
    steps: ["Ask GoFrugal support to turn on the eCommerce API for your store and send the API key.", "Until then, use \"Paste a link\" with a stock export."],
  },
  erpnext: {
    label: "ERPNext",
    mark: "EN",
    blurb: "Open-source ERP by Frappe. Items, stock, sales orders.",
    route: "cloud",
    availability: "live",
    fields: [
      { key: "siteUrl", label: "Site link", url: true, placeholder: "https://yourshop.erpnext.com" },
      { key: "apiKey", label: "API key", help: "User → API Access → Generate keys" },
      { key: "apiSecret", label: "API secret", secret: true },
      { key: "priceList", label: "Selling price list", optional: true, placeholder: "Standard Selling" },
      { key: "warehouse", label: "Warehouse", optional: true, placeholder: "Stores - YS", help: "Stock is read from this warehouse. Empty means all warehouses." },
    ],
    labelField: "siteUrl",
    pullsItems: true,
    pushesOrders: true,
    webhooks: true,
    steps: [
      "In ERPNext, open your user, go to API Access and generate keys.",
      "Paste the site link and keys here.",
      "For instant updates, add a Webhook in ERPNext for Item and Bin (on update) pointing at Tanyverse's webhook link.",
    ],
  },
  odoo: {
    label: "Odoo",
    mark: "O",
    blurb: "Odoo Online or self-hosted. Products, stock and sales orders.",
    route: "cloud",
    availability: "live",
    fields: [
      { key: "url", label: "Odoo link", url: true, placeholder: "https://yourshop.odoo.com" },
      { key: "database", label: "Database", placeholder: "yourshop" },
      { key: "login", label: "Login email" },
      { key: "apiKey", label: "API key", secret: true, help: "Preferences → Account Security → New API key" },
      { key: "warehouseId", label: "Warehouse ID", optional: true, help: "Empty means all warehouses." },
    ],
    labelField: "url",
    pullsItems: true,
    pushesOrders: true,
    webhooks: true,
    steps: ["In Odoo, open My Profile → Account Security and create an API key.", "Paste the link, database, login and key here.", "For instant updates, add an automation rule that sends a webhook to Tanyverse when a product changes."],
  },
  sap_b1: {
    label: "SAP Business One",
    mark: "SAP",
    blurb: "For growing chains. Connects to the Service Layer.",
    route: "cloud",
    availability: "soon",
    fields: [],
    pullsItems: true,
    pushesOrders: true,
    webhooks: false,
    steps: ["Your SAP partner gives Tanyverse a public https Service Layer link and a user.", "Coming in phase 3."],
  },
  business_central: {
    label: "Dynamics 365 Business Central",
    mark: "BC",
    blurb: "Microsoft's ERP. Connects with a Microsoft Entra app.",
    route: "cloud",
    availability: "soon",
    fields: [],
    pullsItems: true,
    pushesOrders: true,
    webhooks: true,
    steps: ["Register an app in Microsoft Entra and allow it in Business Central.", "Coming in phase 3."],
  },
  netsuite: {
    label: "Oracle NetSuite",
    mark: "NS",
    blurb: "Cloud ERP for larger brands.",
    route: "cloud",
    availability: "soon",
    fields: [],
    pullsItems: true,
    pushesOrders: true,
    webhooks: false,
    steps: ["Create an integration record and OAuth 2.0 client in NetSuite.", "Coming in phase 3."],
  },
  ginesys: {
    label: "Ginesys",
    mark: "G",
    blurb: "Retail and fashion chains.",
    route: "cloud",
    availability: "soon",
    fields: [],
    pullsItems: true,
    pushesOrders: true,
    webhooks: true,
    steps: ["Ask Ginesys for the API link and key for your company.", "Coming in phase 3."],
  },
  vyapar: {
    label: "Vyapar / myBillBook",
    mark: "V",
    blurb: "Billing apps without an API. Share your item list as a sheet.",
    route: "link",
    availability: "soon",
    fields: [],
    pullsItems: true,
    pushesOrders: false,
    webhooks: false,
    steps: ["Export your item list to Excel from the app.", "Upload it to Google Sheets, share it as \"Anyone with the link\", and use \"Paste a link\"."],
  },
  feed: {
    label: "Paste a link",
    mark: "↗",
    blurb: "Any ERP: a Google Sheet, CSV or JSON link with your items, prices and stock.",
    route: "link",
    availability: "live",
    fields: [
      { key: "url", label: "Link to your item list", url: true, placeholder: "https://docs.google.com/spreadsheets/d/…", help: "Google Sheets (shared as anyone with the link), or a .csv or .json link your ERP updates." },
    ],
    labelField: "url",
    pullsItems: true,
    pushesOrders: false,
    webhooks: true,
    steps: [
      "Your sheet needs a heading row. Tanyverse understands columns like Item code, Name, Price, MRP, Stock, Barcode, HSN, GST, Unit.",
      "Tanyverse reads the link every 5 minutes. Orders can be fetched by your ERP with a Tany API key.",
    ],
  },
  tany_api: {
    label: "Tany API",
    mark: "API",
    blurb: "For your ERP vendor: push stock and prices to Tanyverse, pull online orders.",
    route: "link",
    availability: "live",
    fields: [],
    pullsItems: true,
    pushesOrders: false,
    webhooks: false,
    steps: ["Create an API key below and give it to your ERP vendor or partner.", "They send items to POST /api/erp/v1/items and read orders from GET /api/erp/v1/orders."],
  },
}

export const erpProfile = (provider: string): ErpProfile | null => (ERP_PROVIDERS as readonly string[]).includes(provider) ? ERP_PROFILES[provider as ErpProvider] : null

const inputSchema = z.object({
  provider: z.enum(ERP_PROVIDERS),
  credentials: z.record(z.string(), z.string().max(4000)),
})

/** Checks what the owner typed against the ERP's fields. The result is what the connection stores, encrypted. */
export function parseErpInput(input: unknown): { ok: true; provider: ErpProvider; credentials: Record<string, string> } | { ok: false; error: string } {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Choose your software and fill in the details." }
  const { provider } = parsed.data
  const profile = ERP_PROFILES[provider]
  if (profile.availability !== "live") return { ok: false, error: `${profile.label} is not ready to connect yet.` }
  if (isAgentProvider(provider)) return { ok: false, error: `${profile.label} connects through Tany Connect on your shop computer.` }
  const credentials: Record<string, string> = {}
  for (const field of profile.fields) {
    const value = (parsed.data.credentials[field.key] ?? "").trim()
    if (!value && !field.optional) return { ok: false, error: `Enter your ${field.label.toLowerCase()}.` }
    if (value && field.url) {
      if (!/^https:\/\//i.test(value)) return { ok: false, error: `The ${field.label.toLowerCase()} must start with https://` }
      credentials[field.key] = value.replace(/\/+$/, "")
    } else if (value) credentials[field.key] = value
  }
  return { ok: true, provider, credentials }
}

/** True for software with an adapter in this build. */
export const isLive = (provider: string) => erpProfile(provider)?.availability === "live"

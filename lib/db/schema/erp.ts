import { boolean, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"

import { dealers } from "./dealers.ts"
import { menuItems } from "./menu.ts"
import { orders } from "./restaurant.ts"

/** What the owner chose for a connection. Kept as JSON so each ERP can carry its own choices. */
export type ErpConnectionSettings = {
  /** Pull products, prices and stock from the ERP. */
  pullItems?: boolean
  /** Send online orders to the ERP. */
  pushOrders?: boolean
  /** Add products in Tany for ERP items not yet in the shop, live at once (hidden until priced). On unless set to false. */
  createMissing?: boolean
  /** Warehouse / branch / location id whose stock the shop sells from. Empty means the ERP's total. */
  warehouseId?: string
  /** sales_order | invoice: the document an online order becomes in the ERP. */
  orderDocument?: "sales_order" | "invoice"
  /** ERP customer the online orders are booked against ("Online customers"), when the ERP needs one. */
  customerId?: string
  /** Universal feed only: how the columns of the pasted sheet are named. */
  columns?: Partial<Record<"code" | "name" | "price" | "mrp" | "stock" | "barcode" | "hsn" | "gst" | "unit" | "group", string>>
  /** Units kept back from the online shop: with 1, the last unit is sold only at the counter. */
  safetyStock?: number
  /** Desktop ERPs (Tally) through Tany Connect: where online sales are booked. Names as the ERP spells them. */
  desktop?: ErpDesktopSettings
}

export type ErpDesktopSettings = {
  /** The Tally company the shop computer reads and books into. */
  company?: string
  /** The ledger online sales are billed to, like "Tany Online Customers". */
  partyLedger?: string
  /** The sales ledger, like "Sales Account" or "Online Sales". */
  salesLedger?: string
  /** The godown online sales are billed out of. Empty means Tally's main location. */
  godown?: string
  /**
   * The godowns whose stock, added together, is shown online. Empty: the bill godown's stock, or every godown's total when
   * no bill godown is chosen (lib/erp/godowns.ts).
   */
  stockGodowns?: string[]
  /**
   * Busy, Marg and other software read through an export folder: the folder on the shop computer to watch. Empty: the
   * folder Tany Connect makes ("Tany Connect" in Documents).
   */
  exportFolder?: string
  /** The voucher type online sales become, usually "Sales". */
  voucherType?: string
  /** Put before Tany's order code to make the bill number, like "TNY-". */
  numberPrefix?: string
  /** intra: online customers are in the shop's state, GST splits into CGST and SGST. inter: all IGST. */
  gstType?: "intra" | "inter"
  /** Output tax ledgers the order's GST is credited to. */
  cgstLedger?: string
  sgstLedger?: string
  igstLedger?: string
  /** Income ledger the delivery fee is credited to, like "Delivery Charges". */
  deliveryLedger?: string
  /** Ledger coupon discounts are debited to, like "Discount Allowed". */
  discountLedger?: string
  /** Where tips for the delivery partner go. Empty: the delivery ledger. */
  tipLedger?: string
}

/** What a shop computer found on its own: the ERP, its companies and the names the settings screen offers. */
export type ErpDeviceDetected = {
  software?: string
  version?: string
  /** False when the ERP is not running or its connection is turned off. */
  reachable?: boolean
  companies?: string[]
  company?: string | null
  itemCount?: number
  ledgers?: string[]
  godowns?: string[]
  voucherTypes?: string[]
  /** Export-folder software: the folder being watched, and the last file read from it. */
  exportFolder?: string
  lastFile?: { name: string; at: string; rows: number } | null
  /** Short, secret-free problem the computer reports, shown to the owner. */
  problem?: string | null
}

/**
 * A shop's link to its ERP or billing software. One per shop: a shop has one book of stock. Credentials are one JSON blob
 * encrypted under the shop's own key (lib/crypto v2) and are never sent to the browser.
 */
export const erpConnections = pgTable(
  "erp_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** Profile key from lib/erp/profiles.ts, like zoho_books or erpnext. */
    provider: text("provider").notNull(),
    /** Something the owner recognises the account by: organisation name, site link. Never a secret. */
    accountLabel: text("account_label").notNull().default(""),
    credentialsEnc: text("credentials_enc").notNull(),
    settings: jsonb("settings").$type<ErpConnectionSettings>().notNull().default({}),
    /** connected | paused | needs_attention */
    status: text("status").notNull().default("connected"),
    /** SHA-256 of the secret in this connection's webhook link. The link itself is shown once, then only rebuilt on request. */
    webhookTokenHash: text("webhook_token_hash"),
    /** Where the last item pull stopped (an ERP timestamp or page token), so large catalogues are read over several runs. */
    cursor: text("cursor"),
    /** Set by a webhook or "Sync now"; the next run syncs this connection first. */
    syncRequestedAt: timestamp("sync_requested_at", { withTimezone: true }),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    /** Short, secret-free reason of the last failure, shown to the owner. */
    lastError: text("last_error"),
    failures: integer("failures").notNull().default(0),
    /** Orders placed before this are never sent: the ERP already has them, or the owner entered them by hand. */
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("erp_connections_dealer_uq").on(t.dealerId)],
)

/**
 * An ERP item ↔ a Tany product. `itemId` is null while the item waits for the owner to match it (the matcher never guesses
 * between two candidates). `ignored` items are left alone by every sync.
 */
export const erpItemLinks = pgTable(
  "erp_item_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").notNull().references(() => erpConnections.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    externalCode: text("external_code").notNull().default(""),
    externalName: text("external_name").notNull().default(""),
    itemId: uuid("item_id").references(() => menuItems.id, { onDelete: "set null" }),
    /** auto (code, barcode or name matched) | owner | created */
    matchedBy: text("matched_by"),
    ignored: boolean("ignored").notNull().default(false),
    /** Last values read from the ERP, shown in the review list and used to skip unchanged items. */
    lastPrice: integer("last_price"),
    lastMrp: integer("last_mrp"),
    lastStock: integer("last_stock"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("erp_item_links_external_uq").on(t.connectionId, t.externalId), index("erp_item_links_dealer_idx").on(t.dealerId), index("erp_item_links_item_idx").on(t.itemId)],
)

/** One online order sent (or being sent) to the ERP. The unique pair means an order is never posted twice. */
export const erpOrderExports = pgTable(
  "erp_order_exports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").notNull().references(() => erpConnections.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    /** pending | sent | failed | cancel_sent | skipped */
    status: text("status").notNull().default("pending"),
    externalId: text("external_id"),
    externalNumber: text("external_number"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("erp_order_exports_order_uq").on(t.connectionId, t.orderId), index("erp_order_exports_dealer_idx").on(t.dealerId, t.status)],
)

export type ErpSyncCounts = {
  read: number
  updated: number
  created: number
  unmatched: number
  ordersSent: number
  ordersFailed: number
  /** New items not added because the plan's product limit is reached, or the trial has ended. */
  notAdded?: number
}

/** A short record of each sync, for the owner's history. Holds counts and a secret-free message only. */
export const erpSyncRuns = pgTable(
  "erp_sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").notNull().references(() => erpConnections.id, { onDelete: "cascade" }),
    /** schedule | webhook | manual | api */
    trigger: text("trigger").notNull(),
    ok: boolean("ok").notNull(),
    counts: jsonb("counts").$type<ErpSyncCounts>().notNull(),
    message: text("message").notNull().default(""),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("erp_sync_runs_dealer_idx").on(t.dealerId, t.startedAt)],
)

/**
 * Keys an ERP vendor or partner uses to push stock to Tany and read orders (the "Tany API" route). Only a SHA-256 of the key
 * is stored; the key is shown once when made. `prefix` is the first characters, so the owner can tell keys apart.
 */
export const erpApiKeys = pgTable(
  "erp_api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("erp_api_keys_dealer_idx").on(t.dealerId)],
)

/**
 * A shop computer running Tany Connect, approved by the owner. It reads the desktop ERP on the shop's own network and talks
 * to Tany outward only, with its own key: only a SHA-256 of the key is stored, and removing the computer stops the key.
 */
export const erpDevices = pgTable(
  "erp_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").notNull().references(() => erpConnections.id, { onDelete: "cascade" }),
    /** The computer's own name, like SHOP-PC. */
    name: text("name").notNull(),
    os: text("os").notNull().default(""),
    agentVersion: text("agent_version").notNull().default(""),
    /** SHA-256 of the computer's key. Before the computer collects its key, the hash of its pairing secret, which no call accepts. */
    tokenHash: text("token_hash").notNull().unique(),
    detected: jsonb("detected").$type<ErpDeviceDetected>().notNull().default({}),
    /** The user who approved it. */
    approvedBy: text("approved_by"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("erp_devices_dealer_idx").on(t.dealerId)],
)

/**
 * A computer asking to be connected. Holds no shop data: the short code the owner sees, a hash of the long secret the computer
 * polls with, and once approved, the id of the shop's own erp_devices row the computer then claims. Lives 15 minutes.
 */
export const erpDevicePairings = pgTable("erp_device_pairings", {
  id: uuid("id").primaryKey().defaultRandom(),
  userCode: text("user_code").notNull().unique(),
  deviceCodeHash: text("device_code_hash").notNull().unique(),
  deviceName: text("device_name").notNull(),
  os: text("os").notNull().default(""),
  agentVersion: text("agent_version").notNull().default(""),
  /** Keyed hash of the computer's IP, to tell the owner whether they approve from the same network. Never the IP itself. */
  ipHash: text("ip_hash"),
  /** pending | opened, opened_remote (the signed-in owner has the approval page open, on the computer's network or not) | approved | denied | claimed */
  status: text("status").notNull().default("pending"),
  /** Set on approval: the shop's device row, made then with this request's secret as its (unusable) key until claimed. */
  deviceId: uuid("device_id").references(() => erpDevices.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

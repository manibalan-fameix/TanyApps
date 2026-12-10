import type { ErpProvider } from "../profiles"
import type { ErpAdapter } from "../types"
import { erpnextAdapter } from "./erpnext"
import { feedAdapter } from "./feed"
import { odooAdapter } from "./odoo"
import { zohoAdapter } from "./zoho"

/** Items for the Tany API route arrive by push (POST /api/erp/v1/items), so there is nothing to read on a schedule. */
const tanyApiAdapter: ErpAdapter = {
  async test() {
    return { accountLabel: "Tany API" }
  },
  async pull() {
    return { items: [], next: null, unchanged: true }
  },
}

const ADAPTERS: Partial<Record<ErpProvider, ErpAdapter>> = {
  zoho_books: zohoAdapter("books"),
  zoho_inventory: zohoAdapter("inventory"),
  erpnext: erpnextAdapter,
  odoo: odooAdapter,
  feed: feedAdapter,
  tany_api: tanyApiAdapter,
}

export const adapterFor = (provider: string): ErpAdapter | null => ADAPTERS[provider as ErpProvider] ?? null

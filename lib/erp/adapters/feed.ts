import { createHash } from "node:crypto"

import type { ErpConnectionSettings } from "../../db/schema/erp"
import { erpFetch, toRupees, toUnits } from "../http"
import { ErpError, type ErpAdapter, type ErpItem } from "../types"

/**
 * "Paste a link": a Google Sheet, CSV or JSON file the shop's ERP keeps up to date. The whole list is read each time (these
 * lists are small), and the cursor holds a fingerprint of the content, so an unchanged file costs one fetch and no writes.
 */

type Column = "code" | "name" | "price" | "mrp" | "stock" | "barcode" | "hsn" | "gst" | "unit" | "group"

/** Heading words ERPs and people use for each column, compared after lowercasing and dropping spaces and punctuation. */
const SYNONYMS: Record<Column, string[]> = {
  code: ["itemcode", "code", "sku", "productcode", "itemno", "itemid", "partno", "alias", "stockitem"],
  name: ["name", "itemname", "productname", "item", "product", "description", "particulars", "stockitemname", "title"],
  price: ["price", "sellingprice", "saleprice", "salesprice", "rate", "sp", "salerate", "sellingrate", "retailprice", "ourprice"],
  mrp: ["mrp", "maximumretailprice", "listprice", "compareatprice", "originalprice"],
  stock: ["stock", "qty", "quantity", "closingstock", "closingqty", "balance", "balanceqty", "available", "availableqty", "stockonhand", "onhand", "instock", "inventory"],
  barcode: ["barcode", "ean", "upc", "gtin", "ean13"],
  hsn: ["hsn", "hsncode", "hsnsac", "hsnorsac", "sac"],
  gst: ["gst", "gstrate", "gstpercent", "tax", "taxrate", "taxpercent", "igst", "igstrate"],
  unit: ["unit", "uom", "units", "unitofmeasure", "per"],
  group: ["group", "category", "stockgroup", "itemgroup", "productgroup", "itemcategory", "productcategory", "department", "under"],
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

/** Which heading is which column: the owner's own choices first, then the synonyms. */
export function mapColumns(headers: string[], chosen: ErpConnectionSettings["columns"] = {}): Partial<Record<Column, number>> {
  const out: Partial<Record<Column, number>> = {}
  const normalised = headers.map(norm)
  for (const column of Object.keys(SYNONYMS) as Column[]) {
    const own = chosen?.[column]
    if (own) {
      const i = normalised.indexOf(norm(own))
      if (i >= 0) {
        out[column] = i
        continue
      }
    }
    for (const word of SYNONYMS[column]) {
      const i = normalised.indexOf(word)
      if (i >= 0 && !Object.values(out).includes(i)) {
        out[column] = i
        break
      }
    }
  }
  return out
}

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. Also reads tab-separated files. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "")
  const firstLine = src.slice(0, src.indexOf("\n") >>> 0)
  const sep = firstLine.split("\t").length > firstLine.split(",").length ? "\t" : ","
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && field === "") quoted = true
    else if (c === sep) {
      row.push(field)
      field = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += c
  }
  if (field !== "" || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""))
}

/** A Google Sheets link as people copy it (edit, view, share) becomes its CSV export link for the same tab. */
export function sheetExportUrl(raw: string): string {
  const url = new URL(raw)
  if (url.hostname !== "docs.google.com") return raw
  const id = url.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)?.[1]
  if (!id || url.pathname.includes("/export") || url.pathname.includes("/pub")) return raw
  const gid = url.searchParams.get("gid") ?? url.hash.match(/gid=(\d+)/)?.[1] ?? "0"
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`
}

/** Rows (first one the headings) into items. Rows without a name are skipped; rows without a code use the name as code. */
export function rowsToItems(rows: string[][], chosen?: ErpConnectionSettings["columns"]): ErpItem[] {
  if (rows.length < 2) return []
  const cols = mapColumns(rows[0], chosen)
  if (cols.name === undefined && cols.code === undefined) throw new ErpError("Tanyverse could not find an item name or code column. Add a heading row like: Item code, Name, Price, Stock.", "data")
  const cell = (r: string[], c: Column) => (cols[c] === undefined ? "" : (r[cols[c]!] ?? "").trim())
  const seen = new Set<string>()
  const items: ErpItem[] = []
  for (const r of rows.slice(1)) {
    const name = cell(r, "name") || cell(r, "code")
    if (!name) continue
    const code = cell(r, "code") || name
    const key = code.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const gst = toRupees(cell(r, "gst").replace("%", ""))
    items.push({
      externalId: key,
      code,
      name,
      price: toRupees(cell(r, "price")),
      mrp: toRupees(cell(r, "mrp")),
      stock: cols.stock === undefined ? undefined : toUnits(cell(r, "stock")),
      barcode: cell(r, "barcode") || undefined,
      hsn: cell(r, "hsn") || undefined,
      gst: gst ?? undefined,
      unit: cell(r, "unit") || undefined,
      group: cell(r, "group") || undefined,
    })
  }
  return items
}

/** JSON: an array of objects, or an object holding one under items / data / products / rows. Keys are read like headings. */
export function jsonToItems(body: unknown, chosen?: ErpConnectionSettings["columns"]): ErpItem[] {
  const list = Array.isArray(body) ? body : ["items", "data", "products", "rows", "result"].map((k) => (body as Record<string, unknown>)?.[k]).find(Array.isArray)
  if (!Array.isArray(list)) throw new ErpError("The JSON link must hold a list of items.", "data")
  const objects = list.filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
  const headers = [...new Set(objects.flatMap((o) => Object.keys(o)))]
  const rows = [headers, ...objects.map((o) => headers.map((h) => (o[h] === null || o[h] === undefined ? "" : String(o[h]))))]
  return rowsToItems(rows, chosen)
}

export const fingerprint = (text: string) => createHash("sha256").update(text).digest("base64url").slice(0, 22)

async function readFeed(url: string, columns?: ErpConnectionSettings["columns"]) {
  const res = await erpFetch(sheetExportUrl(url), { timeoutMs: 20_000 })
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new ErpError("Tanyverse cannot open that link. For Google Sheets, share it as \"Anyone with the link can view\".", "auth")
  if (res.status >= 400) throw new ErpError(`The link answered with error ${res.status}.`, res.status >= 500 ? "temporary" : "data")
  if (/text\/html/i.test(res.contentType) && /<html/i.test(res.text.slice(0, 500))) throw new ErpError("That link opens a web page, not a file. For Google Sheets, share it as \"Anyone with the link can view\".", "auth")
  const looksJson = /json/i.test(res.contentType) || /^\s*[[{]/.test(res.text)
  let items: ErpItem[]
  if (looksJson) {
    let body: unknown
    try {
      body = JSON.parse(res.text)
    } catch {
      throw new ErpError("The JSON at that link could not be read.", "data")
    }
    items = jsonToItems(body, columns)
  } else items = rowsToItems(parseCsv(res.text), columns)
  return { items, print: fingerprint(res.text) }
}

export const feedAdapter: ErpAdapter = {
  async test(ctx) {
    const { items } = await readFeed(ctx.credentials.url, ctx.settings.columns)
    if (!items.length) throw new ErpError("The link has no items yet. Add a heading row and at least one item.", "data")
    const host = new URL(ctx.credentials.url).hostname
    return { accountLabel: `${host} · ${items.length} items` }
  },
  async pull(ctx, _page, memo) {
    const { items, print } = await readFeed(ctx.credentials.url, ctx.settings.columns)
    // Same content as last time: nothing to apply, and stock already reflects it.
    if (memo === print) return { items: [], next: null, memo: print, unchanged: true }
    return { items, next: null, memo: print }
  },
}

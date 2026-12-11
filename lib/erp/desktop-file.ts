import type { ErpConnectionSettings } from "../db/schema/erp"
import { mapColumns, rowsToItems } from "./adapters/feed"
import { ErpError, type ErpItem } from "./types"

/**
 * Stock reports that Busy, Marg and other billing software save as Excel or CSV, read by Tany Connect and sent here as rows.
 * Unlike a sheet made for Tany, a report has title lines above its headings (company, report name, dates), group headings
 * and totals among its rows, and numbers with units ("36.000 Pcs", "1,250.00 Dr"). This finds the heading row, keeps only
 * item rows and cleans the numbers, then reads it like "Paste a link".
 */

/** How many lines from the top the heading row may be. */
const HEADING_WITHIN = 30
const NUMERIC = ["stock", "price", "mrp", "gst"] as const

/** The first row that names an item column (name or code) and a stock or price column. */
export function findHeadingRow(rows: string[][], chosen?: ErpConnectionSettings["columns"]): number {
  for (let i = 0; i < Math.min(rows.length, HEADING_WITHIN); i++) {
    const cols = mapColumns(rows[i], chosen)
    if ((cols.name !== undefined || cols.code !== undefined) && (cols.stock !== undefined || cols.price !== undefined)) return i
  }
  return -1
}

/**
 * The number at the start of a report cell: "36.000 Pcs" → "36", "₹ 1,250.50" → "1250.50", "(5)" and "5 Cr" stay as
 * written for the sign. Blank when the cell holds no number.
 */
export function reportNumber(cell: string): string {
  const s = cell.trim()
  const m = s.match(/^(\()?\s*(-)?\s*(?:₹|rs\.?|inr)?\s*(-)?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)/i)
  if (!m) return ""
  const negative = !!(m[1] || m[2] || m[3])
  return (negative ? "-" : "") + m[4].replace(/,/g, "")
}

const TOTAL = /^(grand\s*total|sub\s*total|total|closing\s*balance|opening\s*balance)\b/i

/** Report rows into items. Throws ErpError, with a message for the owner, when no heading row can be found. */
export function desktopRowsToItems(rows: string[][], chosen?: ErpConnectionSettings["columns"]): ErpItem[] {
  const at = findHeadingRow(rows, chosen)
  if (at < 0) {
    throw new ErpError(
      "Tanyverse could not find the headings in this file. Save a stock report with a heading row that has the item name or code, and the stock or price, like: Item name, Closing stock, Rate.",
      "data",
    )
  }
  const heading = rows[at]
  const cols = mapColumns(heading, chosen)
  const nameAt = cols.name ?? cols.code!
  const numeric = NUMERIC.map((c) => cols[c]).filter((i): i is number => i !== undefined)
  // Reports without a group column show each group as a heading row above its items: carry that name down to them.
  const carryGroup = cols.group === undefined
  const body: string[][] = []
  let group = ""
  for (const raw of rows.slice(at + 1)) {
    const name = (raw[nameAt] ?? "").trim()
    if (!name || TOTAL.test(name)) continue
    const row = raw.map((cell, i) => (numeric.includes(i) ? reportNumber(cell ?? "") : (cell ?? "")))
    // A group heading in a report (a name and no figures at all): not an item.
    if (numeric.length && numeric.every((i) => !row[i])) {
      group = name
      continue
    }
    // Pad short rows so the carried group lands under the added "Group" heading.
    body.push(carryGroup ? [...row, ...Array(Math.max(0, heading.length - row.length)).fill(""), group] : row)
  }
  return rowsToItems(carryGroup ? [[...heading, "Group"], ...body] : [heading, ...body], chosen)
}

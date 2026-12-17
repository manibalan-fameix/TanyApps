// A stand-in for Tany Connect, the Windows program that links TallyPrime on a shop computer to Tany. It talks to Tany exactly
// as the real program will (pair, check in, send stock, book online orders), with a pretend Tally held in memory, so the Tany
// side can be tried on localhost before the real program exists. DEVELOPMENT ONLY: nothing here touches a real Tally.
//
//   node scripts/tany-connect-sim.ts                        pairs with http://localhost:3000, then syncs every 30 seconds
//   node scripts/tany-connect-sim.ts --base http://localhost:3000 --name SHOP-PC --items ./my-items.json
//
// While it runs, type at the prompt to act like the shop counter:
//   sell RICE5 2      a counter sale: Tally's stock goes down, and Tany follows on the next sync
//   stock RICE5 40    set an item's stock in the pretend Tally
//   list              show the pretend Tally's items
//   sync              sync now
//   quit
import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { createInterface } from "node:readline"

type Item = { code: string; name: string; price: number; mrp?: number; stock: number; barcode?: string; hsn?: string; gst?: number; unit?: string }
type Settings = { pullItems: boolean; pushOrders: boolean; partyLedger: string | null; salesLedger: string | null; voucherType: string; numberPrefix: string; company: string | null }
type Order = { code: string; action: "book" | "cancel" | null; status: string; lines: { itemCode: string | null; name: string; qty: number; price: number }[]; total: number; customer: { name: string } }

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg("base", "http://localhost:3000").replace(/\/$/, "")
const NAME = arg("name", "SHOP-PC (test)")
const VERSION = "0.0.0-sim"
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE) && !process.argv.includes("--any-host")) {
  console.error(`Refusing ${BASE}: this stand-in is for a local Tany only. Pass --any-host to use another address on purpose.`)
  process.exit(1)
}

// The pretend Tally: its company, ledgers, godowns, and items with stock.
const tally = {
  company: "Demo Traders (test)",
  ledgers: ["Cash", "Sales Account", "Online Sales", "Tany Online Customers", "Output CGST", "Output SGST"],
  godowns: ["Main Location", "Back Store"],
  voucherTypes: ["Sales", "Sales Online"],
  items: new Map<string, Item>(),
  booked: new Map<string, string>(),
}
const seed: Item[] = process.argv.includes("--items")
  ? (JSON.parse(readFileSync(arg("items", ""), "utf8")) as Item[])
  : [
      { code: "RICE5", name: "Sona Masoori Rice 5kg", price: 420, mrp: 480, stock: 36, hsn: "1006", gst: 5, unit: "bag" },
      { code: "TD1", name: "Toor Dal 1kg", price: 155, mrp: 170, stock: 24, hsn: "0713", gst: 5, unit: "pkt" },
      { code: "SUG1", name: "Sugar 1kg", price: 48, stock: 60, hsn: "1701", gst: 5, unit: "pkt" },
      { code: "OIL1", name: "Sunflower Oil 1L", price: 165, mrp: 185, stock: 18, hsn: "1512", gst: 5, unit: "btl" },
      { code: "TEA250", name: "Tea Powder 250g", price: 140, stock: 2, hsn: "0902", gst: 5, unit: "pkt" },
    ]
for (const item of seed) tally.items.set(item.code.toUpperCase(), { ...item })

let token = ""
let changed = new Set(tally.items.keys())
let timer: NodeJS.Timeout | null = null

async function api(path: string, body?: unknown, method = "POST") {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data.message ?? data.error ?? ""}`)
  return data
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function pair() {
  const started = (await api("/api/erp/v1/agent/pair", { deviceName: NAME, os: `${process.platform} (stand-in)`, agentVersion: VERSION })) as { deviceCode: string; userCode: string; verificationUrl: string; interval: number; expiresIn: number }
  console.log(`\n  Code: ${started.userCode}\n  Approve it in Tany: ${started.verificationUrl}\n  (or Settings → ERP & billing software → TallyPrime → enter the code)\n`)
  if (!process.argv.includes("--no-open") && process.platform === "darwin") spawn("open", [started.verificationUrl], { stdio: "ignore", detached: true }).unref()
  const until = Date.now() + started.expiresIn * 1000
  while (Date.now() < until) {
    await wait(started.interval * 1000)
    const res = (await api("/api/erp/v1/agent/pair/poll", { deviceCode: started.deviceCode }).catch(() => ({ status: "slow_down" }))) as { status: string; token?: string }
    if (res.status === "approved" && res.token) return res.token
    if (res.status === "denied") throw new Error("The owner pressed \"This wasn't me\".")
    if (res.status === "expired") throw new Error("The code expired. Run again for a new one.")
  }
  throw new Error("The code expired. Run again for a new one.")
}

async function cycle(): Promise<number> {
  const answer = (await api("/api/erp/v1/agent/checkin", {
    agentVersion: VERSION,
    os: `${process.platform} (stand-in)`,
    detected: { software: "TallyPrime", version: "5.0 (stand-in)", reachable: true, companies: [tally.company], company: tally.company, itemCount: tally.items.size, ledgers: tally.ledgers, godowns: tally.godowns, voucherTypes: tally.voucherTypes, problem: null },
  })) as { paused: boolean; syncNow: boolean; pollSeconds: number; settings: Settings }
  const s = answer.settings
  if (answer.paused) {
    console.log("· paused in Tany")
    return answer.pollSeconds
  }
  if (answer.syncNow) changed = new Set(tally.items.keys())

  if (s.pullItems && changed.size) {
    const items = [...changed].map((c) => tally.items.get(c)).filter((x): x is Item => !!x)
    const res = await api("/api/erp/v1/items", { items })
    console.log(`· sent ${items.length} item(s): ${res.updated} updated, ${res.unmatched} not matched yet`)
    changed = new Set()
  }

  if (s.pushOrders) {
    const { orders } = (await api("/api/erp/v1/orders?pending=1", undefined, "GET")) as { orders: Order[] }
    for (const order of orders) {
      if (!s.partyLedger || !s.salesLedger) {
        console.log(`· order ${order.code} waits: choose the ledgers in Tany`)
        break
      }
      if (order.action === "book") {
        const missing = order.lines.find((l) => !l.itemCode || !tally.items.has(l.itemCode.toUpperCase()))
        if (missing) {
          await api(`/api/erp/v1/orders/${order.code}/ack`, { result: "failed", error: `"${missing.name}" is not a stock item in Tally. Link it under Items.` })
          console.log(`· order ${order.code} not booked: ${missing.name} unknown`)
          continue
        }
        const number = `${s.numberPrefix}${order.code}`
        for (const l of order.lines) {
          const item = tally.items.get(l.itemCode!.toUpperCase())!
          item.stock -= l.qty
          changed.add(item.code.toUpperCase())
        }
        tally.booked.set(order.code, number)
        await api(`/api/erp/v1/orders/${order.code}/ack`, { erpNumber: number })
        console.log(`· booked ${s.voucherType} ${number} for ${order.customer.name}: ₹${order.total} to "${s.partyLedger}"`)
      } else if (order.action === "cancel") {
        for (const l of order.lines) {
          const item = l.itemCode ? tally.items.get(l.itemCode.toUpperCase()) : undefined
          if (item) {
            item.stock += l.qty
            changed.add(item.code.toUpperCase())
          }
        }
        await api(`/api/erp/v1/orders/${order.code}/ack`, { result: "cancelled" })
        console.log(`· cancelled ${tally.booked.get(order.code) ?? order.code} in Tally`)
      }
    }
  }
  return answer.pollSeconds
}

function schedule(seconds: number) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(run, seconds * 1000)
}

async function run() {
  try {
    schedule(await cycle())
  } catch (error) {
    console.error(`! ${(error as Error).message}`)
    if (/→ 401/.test((error as Error).message)) {
      console.error("! This computer was removed in Tany. Run again to connect it.")
      process.exit(1)
    }
    schedule(30)
  }
}

token = await pair()
console.log(`Connected as "${NAME}". Syncing every 30 seconds. Type: sell CODE QTY · stock CODE QTY · list · sync · quit\n`)
void run()

const rl = createInterface({ input: process.stdin })
rl.on("line", (line) => {
  const [cmd, code, qty] = line.trim().split(/\s+/)
  const item = code ? tally.items.get(code.toUpperCase()) : undefined
  if (cmd === "quit") process.exit(0)
  else if (cmd === "list") for (const i of tally.items.values()) console.log(`  ${i.code.padEnd(8)} ${String(i.stock).padStart(5)}  ₹${i.price}  ${i.name}`)
  else if (cmd === "sync") void run()
  else if ((cmd === "sell" || cmd === "stock") && item && Number.isInteger(Number(qty))) {
    item.stock = cmd === "sell" ? item.stock - Number(qty) : Number(qty)
    changed.add(item.code.toUpperCase())
    console.log(`  ${item.code} now ${item.stock} in Tally. Tany follows on the next sync (type "sync" to send now).`)
  } else console.log("  sell CODE QTY · stock CODE QTY · list · sync · quit")
})

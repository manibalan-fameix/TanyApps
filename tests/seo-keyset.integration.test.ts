import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { eq } from "drizzle-orm"
import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
describe.skipIf(!url)("SEO keyset inventory on PostgreSQL", () => {
  let database: typeof import("../lib/db/client")
  let schema: typeof import("../lib/db/schema")
  let scoped: typeof import("../lib/db/scoped")
  let tenant: string
  let other: string
  beforeAll(async () => {
    process.env.DATABASE_URL = url
    database = await import("../lib/db/client")
    schema = await import("../lib/db/schema")
    scoped = await import("../lib/db/scoped")
    const rows = await database.unscopedDb.insert(schema.dealers).values(
      ["one", "two"].map(name => ({slug:"seo-"+randomUUID().slice(0,12),displayName:name,industry:"retail" as const,theme:{primary:"",primaryForeground:"",accent:"",radius:"md" as const}})),
    ).returning()
    tenant = rows[0].id
    other = rows[1].id
  })
  afterAll(async () => { await database?.pool.end() })
  it("keeps range membership stable through deletion, insertion and withdrawal", async () => {
    const db = scoped.scopedDb(tenant)
    const prefix = randomUUID().slice(0,24)
    const ids = [1,2,3,4].map(n => prefix+String(n).padStart(12,"0"))
    for (const id of ids) await db.menuItems.insert({id,name:id,price:10})
    const boundary = (await db.publicItemIds(2))[1].id
    await db.menuItems.delete(eq(schema.menuItems.id,ids[0]))
    await scoped.scopedDb(other).menuItems.insert({name:"foreign",price:10})
    await db.menuItems.update({published:false},eq(schema.menuItems.id,ids[2]))
    const inserted = prefix+"000000000000"
    await db.menuItems.insert({id:inserted,name:"new",price:20})
    const first = await db.publicItemIds(5000,undefined,boundary)
    const second = await db.publicItemIds(5000,boundary)
    expect(first.map(row=>row.id)).toEqual([inserted,ids[1]])
    expect(second.map(row=>row.id)).toEqual([ids[3]])
    await db.menuItems.update({published:true},eq(schema.menuItems.id,ids[2]))
    expect((await db.publicItemIds(5000,boundary)).map(row=>row.id)).toEqual(ids.slice(2))
  })
})

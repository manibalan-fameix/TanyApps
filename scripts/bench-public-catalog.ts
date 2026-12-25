// Creates a uniquely named synthetic schema on an explicitly marked staging/disposable database.
// Every benchmark connection uses the scratch schema. No application inventory or payment table is touched.
import { randomUUID } from "node:crypto"
import { performance } from "node:perf_hooks"
import { Pool } from "pg"

const url = process.env.SEO_BENCH_DATABASE_URL
if (!url) throw new Error("Set SEO_BENCH_DATABASE_URL explicitly.")
const pool = new Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10000 })
const schema = "seo_bench_" + randomUUID().replaceAll("-", "")
const {rows:[identity]} = await pool.query("select shobj_description(oid,'pg_database') as marker from pg_database where datname=current_database()")
if (!["tany:environment=staging","tany:disposable-test-db"].includes(identity.marker)) {
  await pool.end()
  throw new Error("Expected the exact staging or disposable database marker.")
}
const setup = await pool.connect()
let created = false
const timings: Record<string,number[]> = {}
const started = performance.now()
try {
  await setup.query("create schema "+schema)
  created = true
  await setup.query(`create table ${schema}.tenants (id int primary key, host text unique, custom_host text);
    create table ${schema}.categories (id int, tenant int, title text, primary key(tenant,id));
    create table ${schema}.items (id uuid primary key, tenant int not null, category int not null, name text, price int, portions jsonb, stock int, published boolean not null);
    create index item_public_page on ${schema}.items(tenant,published,id);`)
  await setup.query(`insert into ${schema}.tenants select i, 'seo-fixture-'||i||'.tanystaging.in',
    case when i%4=0 then 'shop-'||i||'.example.test' end from generate_series(1,2000) i;
    insert into ${schema}.categories select j,i,(array['Staples','Snacks','Tea','Bakery'])[j] from generate_series(1,2000) i cross join generate_series(1,4) j;
    insert into ${schema}.items select gen_random_uuid(),case when i<=60000 then 1 else 2+(i-60001)%1999 end,1+i%4,
      (array['Rice','Millet crackers','Assam tea','Wheat bread'])[1+i%4]||' '||i,40+i%500,
      jsonb_build_array(jsonb_build_object('label','250 g','price',40+i%500),jsonb_build_object('label','500 g','price',78+i%1000)),
      i%50,true from generate_series(1,200000) i;
    analyze ${schema}.items;`)
  const {rows:[shape]} = await setup.query(`select count(*)::int listings,count(distinct tenant)::int businesses,count(*) filter(where tenant=1)::int largest,pg_total_relation_size('${schema}.items')::int item_bytes from ${schema}.items`)
  if (shape.businesses !== 2000 || shape.listings !== 200000 || shape.largest !== 60000) throw new Error("Fixture mismatch")
  const clients = await Promise.all(Array.from({length:6},() => pool.connect()))
  try {
    const [bulk,...readers] = clients
    const crawl = async (client: typeof setup, reader:number) => {
      let after = "00000000-0000-0000-0000-000000000000"
      for(let page=0;page<24;page++) {
        const size=reader===0 ? 5000 : 32
        const tenant=reader<3 ? 1 : 2+(reader*24+page)%1999
        const start=performance.now()
        const {rows}=await client.query(`select id from ${schema}.items where tenant=$1 and published and id>$2 order by id limit $3`,[tenant,after,size])
        const key=size===5000?"shard_5000":"page_32"
        ;(timings[key]??=[]).push(performance.now()-start)
        after=rows.length===size ? rows.at(-1).id : "00000000-0000-0000-0000-000000000000"
      }
    }
    const change = await Promise.all([
      bulk.query(`update ${schema}.items set price=price+1 where id in (select id from ${schema}.items where tenant=1 order by id limit 10000)`),
      ...readers.map(crawl),
    ])
    const {rows:[plan]} = await setup.query(`explain (analyze,buffers,format json) select id from ${schema}.items where tenant=1 and published order by id limit 5000`)
    const summary=Object.fromEntries(Object.entries(timings).map(([key,values])=>{
      values.sort((a,b)=>a-b)
      return [key,{queries:values.length,p50_ms:Math.round(values[Math.floor(values.length*.50)]),p95_ms:Math.round(values[Math.ceil(values.length*.95)-1])}]
    }))
    console.log(JSON.stringify({target:identity.marker,...shape,synthetic_custom_hosts:500,updated:change[0].rowCount,elapsed_seconds:(performance.now()-started)/1000,round_trip:summary,shard_plan:plan["QUERY PLAN"][0].Plan["Node Type"],shared_buffer_hits:plan["QUERY PLAN"][0].Plan["Shared Hit Blocks"],shared_buffer_reads:plan["QUERY PLAN"][0].Plan["Shared Read Blocks"]}))
  } finally { clients.forEach(c=>c.release()) }
} finally {
  if(created) await setup.query("drop schema "+schema+" cascade")
  setup.release()
  await pool.end()
}

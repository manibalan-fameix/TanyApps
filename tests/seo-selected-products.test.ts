import { afterEach, expect, it, vi } from "vitest"
const mocks = vi.hoisted(()=>({dealer:vi.fn(),select:vi.fn(),scoped:vi.fn()}))
vi.mock("../lib/tenant/dealer",()=>({getPublicDealer:mocks.dealer}))
vi.mock("../lib/db/scoped",()=>({scopedDb:mocks.scoped}))
import { GET } from "../app/api/t/catalogue/route"
const id = "10000000-0000-4000-8000-000000000001"
afterEach(()=>vi.resetAllMocks())
function setup() {
  mocks.dealer.mockResolvedValue({id:"tenant",industry:"retail",suspended:false})
  mocks.scoped.mockReturnValue({menuItems:{select:mocks.select}})
  mocks.select.mockResolvedValue([])
}
it("requires host resolution and a currently accessible store",async()=>{
  setup()
  expect((await GET(new Request("https://shop.test/api/t/catalogue"))).status).toBe(404)
  mocks.dealer.mockResolvedValue({id:"tenant",industry:"retail",suspended:true})
  expect((await GET(new Request("https://shop.test/api/t/catalogue?id="+id,{headers:{"x-tenant-slug":"shop"}}))).status).toBe(404)
  expect(mocks.select).not.toHaveBeenCalled()
})
it("rejects over-sized and invalid selections before querying inventory",async()=>{
  setup()
  for(const query of ["id=bad",new URLSearchParams(Array.from({length:65},()=>["id",id])).toString()]) {
    expect((await GET(new Request("https://shop.test/api/t/catalogue?"+query,{headers:{"x-tenant-slug":"shop"}}))).status).toBe(400)
  }
  expect(mocks.select).not.toHaveBeenCalled()
})
it("uses the resolved tenant and returns an uncached public projection",async()=>{
  setup()
  mocks.select.mockResolvedValue([{id,name:"Rice",price:42,stockQuantity:9,dealerId:"tenant",published:true,portions:[],details:{}}])
  const result=await GET(new Request("https://shop.test/api/t/catalogue?id="+id,{headers:{"x-tenant-slug":"shop"}}))
  expect(mocks.scoped).toHaveBeenCalledWith("tenant")
  expect(mocks.select.mock.calls[0][1]).toEqual({limit:64})
  expect(result.headers.get("cache-control")).toBe("private, no-store")
  const body=await result.json()
  expect(body[0]).toMatchObject({id,name:"Rice",price:42})
  expect(body[0]).not.toHaveProperty("stockQuantity")
  expect(body[0]).not.toHaveProperty("dealerId")
})

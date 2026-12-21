"use client"

import { useEffect, useState } from "react"

import { SendWithRapido } from "@/components/restaurant/send-with-rapido"
import { ToggleChip } from "@/components/app/toggle-chip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

import { testLinks, type Stop } from "./links"

// Public landmarks in Chennai, never a real customer's address.
const PRODUCTS: { id: string; label: string; pickup: Stop; drop: Stop }[] = [
  {
    id: "eats",
    label: "TanyEats",
    pickup: { name: "Sample restaurant", lat: 13.0418, lng: 80.2341, address: "T Nagar, Chennai 600017" },
    drop: { name: "Sample guest", lat: 13.085, lng: 80.2101, address: "Anna Nagar Tower Park, Anna Nagar, Chennai 600040" },
  },
  {
    id: "retail",
    label: "TanyRetail",
    pickup: { name: "Sample shop", lat: 13.0339, lng: 80.2695, address: "Mylapore, Chennai 600004" },
    drop: { name: "Sample customer", lat: 13.0012, lng: 80.2565, address: "Adyar, Chennai 600020" },
  },
]
const RESULTS = ["Drop + receiver", "Parcel with drop", "Parcel, no drop", "Ride page", "Home page", "Nothing"]

export function RapidoTest() {
  const [results, setResults] = useState<Record<string, string>>({})
  const [receiver, setReceiver] = useState({ name: "Test Receiver", phone: "" })
  // Kept on this phone, because coming back from Rapido can reload the page.
  useEffect(() => {
    const saved = localStorage.getItem("rapido-test")
    if (saved) queueMicrotask(() => setResults(JSON.parse(saved) as Record<string, string>))
  }, [])
  const pick = (key: string, value: string) =>
    setResults((all) => {
      const next = { ...all, [key]: value }
      localStorage.setItem("rapido-test", JSON.stringify(next))
      return next
    })
  const summary = PRODUCTS.flatMap((p) => testLinks(p.pickup, p.drop, receiver).flatMap((l) => {
    const result = results[`${p.id}-${l.id}`]
    return result ? [`${p.label} ${l.id}: ${result}`] : []
  })).join("\n")

  return (
    <main className="mx-auto grid w-full max-w-xl gap-4 p-4">
      <h1 className="text-2xl font-semibold">Rapido link test</h1>
      <p className="text-sm text-muted-foreground">Tap Open, see where Rapido lands, come back and tick it. Close Rapido fully between tests. Do not book.</p>
      <Card>
        <CardHeader>
          <CardTitle>The real button</CardTitle>
          <CardDescription>As it shows on a delivery order, for a sample customer at Anna Nagar Tower Park.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          <SendWithRapido pin={{ lat: 13.085, lng: 80.2101 }} phone={receiver.phone || "+91 98765 43210"} address="Anna Nagar Tower Park, Chennai 600040" />
        </CardContent>
      </Card>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Receiver for tests 13 to 17. Use your own number.</p>
        <Input aria-label="Receiver name" value={receiver.name} onChange={(e) => setReceiver({ ...receiver, name: e.target.value })} />
        <Input aria-label="Receiver phone" inputMode="tel" placeholder="10-digit mobile" value={receiver.phone} onChange={(e) => setReceiver({ ...receiver, phone: e.target.value })} />
      </div>
      <Tabs defaultValue="eats">
        <TabsList>
          {PRODUCTS.map((p) => <TabsTrigger key={p.id} value={p.id}>{p.label}</TabsTrigger>)}
        </TabsList>
        {PRODUCTS.map((p) => (
          <TabsContent key={p.id} value={p.id} className="grid gap-4">
            <p className="text-sm">From {p.pickup.address}<br />To {p.drop.address}</p>
            {testLinks(p.pickup, p.drop, receiver).map((l) => {
              const key = `${p.id}-${l.id}`
              return (
                <Card key={l.id}>
                  <CardHeader>
                    <CardTitle>{l.id}. {l.title}</CardTitle>
                    <CardDescription>{l.note}</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    <Button className="w-fit" nativeButton={false} render={<a href={l.href} />}>Open</Button>
                    <div className="flex flex-wrap gap-2">
                      {RESULTS.map((r) => <ToggleChip key={r} on={results[key] === r} onClick={() => pick(key, r)}>{r}</ToggleChip>)}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </TabsContent>
        ))}
      </Tabs>
      <Textarea readOnly rows={6} aria-label="Results" placeholder="Your results appear here." value={summary} />
    </main>
  )
}

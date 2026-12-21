import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { RapidoTest } from "./rapido-test"

export const metadata: Metadata = { title: "Rapido link test", robots: { index: false } }
export const dynamic = "force-dynamic"

/** Local testing only: which link opens Rapido on Parcel with the drop filled in. Delete once the Send with Rapido button is built. */
export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound()
  return <RapidoTest />
}

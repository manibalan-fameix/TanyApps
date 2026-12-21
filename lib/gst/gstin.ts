/** GST numbers (GSTIN): checking one an owner types, and turning a lookup's answer into what onboarding fills in. No network here. */

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
/** gstinapi.in's free test number: it always answers with a fixed sample and costs nothing. */
export const TEST_GSTIN = "00AAAAA0000A1ZT"

/** Upper case, without spaces or dashes. */
export const cleanGstin = (raw: string) =>
  raw.toUpperCase().replace(/[\s-]/g, "")

/** The 15th character is a check digit over the first 14 (mod 36, weights 1 and 2). */
export function gstinCheckDigit(first14: string): string {
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2)
    sum += Math.floor(product / 36) + (product % 36)
  }
  return CHARS[(36 - (sum % 36)) % 36]
}

/** True when the shape and check digit are right. A typo is caught here, before a paid lookup. */
export function isValidGstin(raw: string): boolean {
  const g = cleanGstin(raw)
  if (g === TEST_GSTIN) return true
  return SHAPE.test(g) && gstinCheckDigit(g.slice(0, 14)) === g[14]
}

/** "SRI MURUGAN STORES PVT LTD" reads "Sri Murugan Stores Pvt Ltd". Names already in mixed case are left alone. */
export function tidyName(raw: string | null | undefined): string {
  const s = (raw ?? "").replace(/\s+/g, " ").trim()
  if (s !== s.toUpperCase()) return s
  return s
    .toLowerCase()
    .replace(
      /(^|[\s(&/.-])([a-z])/g,
      (_, p: string, c: string) => p + c.toUpperCase()
    )
}

/** What the GST register says about a business. Kept encrypted under the business's own key (lib/gst/store.ts). */
export type GstRecord = {
  gstin: string
  legalName: string
  /** The name customers know: the trade name, or the legal name when there is none. */
  shopName: string
  tradeName: string
  status: string
  active: boolean
  taxpayerType: string
  /** Proprietorship, Partnership, Private Limited Company... */
  constitution: string
  registrationDate: string
  cancellationDate: string
  state: string
  /** The principal place of business on one line, with district, state and PIN code. */
  address: string
  city: string
  district: string
  pincode: string
  otherAddresses: {
    address: string
    city: string
    pincode: string
    nature: string
  }[]
  natureOfBusiness: string[]
  eInvoice: string
  stateJurisdiction: string
  centreJurisdiction: string
  /** When the GST register last changed this record, and when Tany looked it up. */
  registerUpdated: string
  lookedUpAt: string
}
/** Every field empty: a record saved by an older version, or a partial answer, reads as this plus what it has. */
export const EMPTY_GST_RECORD: GstRecord = {
  gstin: "",
  legalName: "",
  shopName: "",
  tradeName: "",
  status: "",
  active: false,
  taxpayerType: "",
  constitution: "",
  registrationDate: "",
  cancellationDate: "",
  state: "",
  address: "",
  city: "",
  district: "",
  pincode: "",
  otherAddresses: [],
  natureOfBusiness: [],
  eInvoice: "",
  stateJurisdiction: "",
  centreJurisdiction: "",
  registerUpdated: "",
  lookedUpAt: "",
}
/** Onboarding fills in from the same record. */
export type GstDetails = GstRecord

type AddressDetails = {
  city?: string | null
  district?: string | null
  state?: string | null
  pincode?: string | null
}
/** The `data` object of a gstinapi.in lookup. Every field may be missing or null. */
export type GstApiData = {
  gstin?: string
  legal_name?: string | null
  trade_name?: string | null
  status?: string | null
  taxpayer_type?: string | null
  business_constitution?: string | null
  registration_date?: string | null
  cancellation_date?: string | null
  address?: string | null
  city?: string | null
  pincode?: string | null
  address_details?: AddressDetails | null
  nature_of_business?: string[] | string | null
  einvoice_status?: string | null
  state_jurisdiction?: string | null
  centre_jurisdiction?: string | null
  last_updated?: string | null
  additional_addresses?:
    | {
        address?: string | null
        city?: string | null
        pincode?: string | null
        nature?: string | null
      }[]
    | null
}

const text = (v: unknown, max = 200) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : ""

/** The town from the register: its city, else its district, else the last part of "Saidapet, Chennai". */
function townOf(d: GstApiData): string {
  const fromParts = d.address_details?.city || d.address_details?.district
  if (fromParts) return tidyName(fromParts)
  const last = (d.city ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .pop()
  return tidyName(last ?? "")
}

/** "1/30/2, Nethaji Street, Piravaloor" plus the district, state and PIN code it leaves out. */
export function fullAddress(street: string, ...more: string[]): string {
  const have = street.toLowerCase()
  const extra = more
    .map((m) => m.trim())
    .filter(
      (m, i, all) =>
        m !== "" && !have.includes(m.toLowerCase()) && all.indexOf(m) === i
    )
  return [street, ...extra].filter(Boolean).join(", ").slice(0, 300)
}

export function toGstDetails(
  gstin: string,
  d: GstApiData,
  now = new Date()
): GstRecord {
  const legalName = tidyName(d.legal_name)
  const status = text(d.status, 40)
  const parts = d.address_details ?? {}
  const pincode = text(d.pincode ?? parts.pincode, 10)
  const district = tidyName(text(parts.district, 60))
  const state = tidyName(text(parts.state, 60))
  const nature = Array.isArray(d.nature_of_business)
    ? d.nature_of_business
    : d.nature_of_business
      ? [d.nature_of_business]
      : []
  return {
    gstin: cleanGstin(d.gstin ?? gstin),
    legalName,
    shopName: tidyName(d.trade_name) || legalName,
    tradeName: tidyName(d.trade_name),
    status,
    active: status.toLowerCase() === "active",
    taxpayerType: text(d.taxpayer_type, 60),
    constitution: text(d.business_constitution, 80),
    registrationDate: text(d.registration_date, 10),
    cancellationDate: text(d.cancellation_date, 10),
    state,
    address: fullAddress(text(d.address), district, state, pincode),
    city: townOf(d).slice(0, 60),
    district,
    pincode,
    otherAddresses: (d.additional_addresses ?? []).slice(0, 20).map((a) => ({
      address: fullAddress(text(a.address), text(a.pincode, 10)),
      city: tidyName(text(a.city, 60)),
      pincode: text(a.pincode, 10),
      nature: text(a.nature, 200),
    })),
    natureOfBusiness: nature
      .map((n) => text(n, 80))
      .filter(Boolean)
      .slice(0, 20),
    eInvoice: text(d.einvoice_status, 10),
    stateJurisdiction: tidyName(text(d.state_jurisdiction, 80)),
    centreJurisdiction: tidyName(text(d.centre_jurisdiction, 80)),
    registerUpdated: text(d.last_updated, 10),
    lookedUpAt: now.toISOString(),
  }
}

/** Where a lead has got to, in order. The database's `lead_status`. */
export const LEAD_STAGES = ["new", "contacted", "visited", "won", "lost"] as const
export type LeadStatus = (typeof LEAD_STAGES)[number]

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = { new: "New", contacted: "Contacted", visited: "Visited", won: "Won", lost: "Lost" }

/** How the person got in touch. The database's `lead_source`. */
export const LEAD_SOURCE_LABEL = { test_drive: "Test drive", enquiry: "Enquiry", hold: "Booked the car" } as const
export type LeadSource = keyof typeof LEAD_SOURCE_LABEL

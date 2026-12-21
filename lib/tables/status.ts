export const TABLE_STATUSES = ["new", "confirmed", "seated", "completed", "no_show", "declined", "cancelled"] as const
export type TableStatus = (typeof TABLE_STATUSES)[number]

export const TABLE_STATUS_LABEL: Record<TableStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  seated: "Seated",
  completed: "Completed",
  no_show: "Did not come",
  declined: "Declined",
  cancelled: "Cancelled by guest",
}

/** Whether a booking with this status keeps its table. */
export const holdsTable = (status: string) => status === "new" || status === "confirmed" || status === "seated"

/** What staff can set. Only a guest cancels; a request without a table is only confirmed or declined. */
export const staffStatuses = (hasTable: boolean): TableStatus[] => (hasTable ? ["confirmed", "seated", "completed", "no_show", "declined"] : ["confirmed", "declined"])

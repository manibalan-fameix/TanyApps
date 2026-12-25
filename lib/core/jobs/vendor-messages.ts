import { pushWaitingLeads } from "../../push/new-lead"
import { pushWaitingOrders } from "../../push/new-order"
import { sendWaitingBookingAlerts } from "../../vendor-messages/booking-alert"
import { sendVendorMessages } from "../../vendor-messages/send"
import { safeErrorMessage } from "../safe-error"
import type { Job } from "../scheduler"

/** New-order and new-lead alerts to phones that could not go out at once. Then booking alerts that could not go out at once, then welcome and trial-ending messages to vendors, from Tany's own number. The WhatsApp part does nothing unless VENDOR_MESSAGES_ENABLED is "true". */
export const vendorMessagesJob: Job = {
  name: "vendor-messages",
  run: async () => {
    // The newest news first: a booking alert is only worth sending for an hour.
    const started = Date.now()
    const pushed = await pushWaitingOrders().catch((error) => `order alerts failed: ${safeErrorMessage(error)}`)
    const told = Date.now() - started > 4_000 ? "lead alerts wait for the next run" : await pushWaitingLeads().catch((error) => `lead alerts failed: ${safeErrorMessage(error)}`)
    const alerts = `${pushed}; ${told}; ${Date.now() - started > 4_000 ? "booking alerts wait for the next run" : await sendWaitingBookingAlerts()}`
    // Both together must end inside the cron call's 25 seconds, so a slow run leaves the rest for the next one, 5 minutes later.
    return `${alerts}; ${Date.now() - started > 2_000 ? "account messages wait for the next run" : await sendVendorMessages()}`
  },
}

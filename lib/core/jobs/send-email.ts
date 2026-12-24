import { sendDueEmails } from "../../email/sender"
import type { Job } from "../scheduler"

/** Sends queued emails that were not sent right away. Does nothing, and touches no data, unless EMAIL_SENDING_ENABLED is "true". */
export const sendEmailJob: Job = {
  name: "send-email",
  run: () => sendDueEmails(),
}

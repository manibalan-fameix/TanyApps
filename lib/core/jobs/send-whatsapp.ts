import { sendDueUpdates } from "../../whatsapp/sender"
import type { Job } from "../scheduler"

/** Sends queued WhatsApp order updates. Does nothing, and touches no data, unless WHATSAPP_SENDING_ENABLED is "true". */
export const sendWhatsAppJob: Job = {
  name: "send-whatsapp",
  run: () => sendDueUpdates(),
}

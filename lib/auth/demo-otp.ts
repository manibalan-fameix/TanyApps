/**
 * Demo numbers with a fixed code, from WHATSAPP_OTP_TEST_NUMBERS ("9876543210:123456,..."), for owner and customer sign-in alike.
 * Development server only: a deployed site ignores the setting, and the deploy check refuses it. Server only.
 */
function demoNumbers(): Map<string, string> {
  const list = new Map<string, string>()
  if (process.env.NODE_ENV !== "development") return list
  for (const entry of (process.env.WHATSAPP_OTP_TEST_NUMBERS ?? "").split(",")) {
    const m = /^([6-9][0-9]{9}):(\d{6})$/.exec(entry.trim())
    if (m) list.set(`+91${m[1]}`, m[2])
  }
  return list
}

/** The fixed code of an E.164 number, or null when it is not a demo number. */
export const demoCode = (phone: string): string | null => demoNumbers().get(phone) ?? null

/** The demo numbers, without their codes, so the customer sign-in page knows not to ask Firebase for an SMS. */
export const demoPhones = (): string[] => [...demoNumbers().keys()]

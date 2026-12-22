"use client"

/** Opens Meta's Embedded Signup window. Adapted from the team's WhatsApp service. Tany never sees the Meta password. */

export type SignupConfig = { appId: string; configId: string; graphVersion: string }
export type SignupResult = { code: string; wabaId?: string; phoneNumberId?: string }

type LoginResponse = { authResponse?: { code?: string } | null }
type FacebookSdk = {
  init: (options: object) => void
  login: (callback: (response: LoginResponse) => void, options: object) => void
}
type MetaWindow = Window & { FB?: FacebookSdk; fbAsyncInit?: () => void }

let sdk: Promise<FacebookSdk> | null = null

export function loadMetaSdk(config: SignupConfig): Promise<FacebookSdk> {
  sdk ??= new Promise<FacebookSdk>((resolve, reject) => {
    const w = window as MetaWindow
    const timer = window.setTimeout(() => reject(new Error("timeout")), 15_000)
    w.fbAsyncInit = () => {
      window.clearTimeout(timer)
      w.FB!.init({ appId: config.appId, cookie: true, xfbml: false, version: config.graphVersion })
      resolve(w.FB!)
    }
    const script = document.createElement("script")
    script.src = "https://connect.facebook.net/en_US/sdk.js"
    script.async = true
    script.crossOrigin = "anonymous"
    script.onerror = () => {
      window.clearTimeout(timer)
      script.remove()
      reject(new Error("blocked"))
    }
    document.head.appendChild(script)
  })
  sdk.catch(() => {
    sdk = null
  })
  return sdk
}

const fromMeta = (origin: string) => origin === "https://www.facebook.com" || /^https:\/\/[a-z0-9-]+\.facebook\.com$/.test(origin)
const numericId = (value: unknown) => (typeof value === "string" && /^\d{1,40}$/.test(value) ? value : undefined)

/** Call straight from a click, with the SDK already loaded, or the browser blocks the window. Resolves null if closed early. */
export function openSignup(facebook: FacebookSdk, config: SignupConfig): Promise<SignupResult | null> {
  return new Promise((resolve) => {
    // Meta posts which account and number were chosen. They are only hints: the server checks them with Meta.
    let hints: { wabaId?: string; phoneNumberId?: string } = {}
    let heard: (() => void) | null = null
    let heardFinish = false
    const onMessage = (event: MessageEvent) => {
      if (!fromMeta(event.origin)) return
      try {
        const message = typeof event.data === "string" ? JSON.parse(event.data) : event.data
        if (message?.type !== "WA_EMBEDDED_SIGNUP" || !String(message.event ?? "").startsWith("FINISH")) return
        // Version 5 lists the accounts; with several, the server finds the one that has the chosen number.
        const accounts: unknown[] = Array.isArray(message.data?.messaging_account_ids) ? message.data.messaging_account_ids : [message.data?.waba_id]
        hints = { wabaId: accounts.length === 1 ? numericId(accounts[0]) : undefined, phoneNumberId: numericId(message.data?.phone_number_id) }
        heardFinish = true
        heard?.()
      } catch {
        // Not a message from the signup window.
      }
    }
    window.addEventListener("message", onMessage)
    const finish = async (response: LoginResponse) => {
      const code = response.authResponse?.code
      if (code && !heardFinish)
        await new Promise<void>((done) => {
          heard = done
          window.setTimeout(done, 4_000)
        })
      window.removeEventListener("message", onMessage)
      resolve(code ? { code, ...hints } : null)
    }
    // Keeping the number in the phone's WhatsApp Business app as well needs Tany to copy its chats within a day, which is not built, so
    // that choice is turned off in Meta's window.
    const extras = { version: "v5", features: [{ name: "whatsapp_business_app_onboarding", enabled: false }] }
    // Meta's SDK refuses an async callback.
    facebook.login((response) => void finish(response), { config_id: config.configId, response_type: "code", override_default_response_type: true, extras })
  })
}

import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const binding = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { EMAIL: binding } }) }))

import { normalizeEmail } from "../lib/email/address"
import { cleanName, emailProviderName, shopSender, tanySender } from "../lib/email/config"
import { type OutgoingEmail, resultForCloudflareCode } from "../lib/email/provider"
import { cloudflareApiProvider } from "../lib/email/providers/cloudflare-api"
import { cloudflareBindingProvider } from "../lib/email/providers/cloudflare-binding"
import { folderProvider } from "../lib/email/providers/folder"
import { TEMPLATES, type TemplateKey, previewProps, renderEmail } from "../lib/email/render"

const email: OutgoingEmail = {
  from: { name: "Copper Potz", email: "orders@shops.tany.in" },
  to: "someone@example.com",
  replyTo: "owner@copperpotz.in",
  subject: "Hello",
  html: "<p>Hello</p>",
  text: "Hello",
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  binding.send.mockReset()
})

describe("email settings", () => {
  it("sends nothing from a developer's machine unless told to", () => {
    vi.stubEnv("EMAIL_PROVIDER", "")
    vi.stubEnv("NODE_ENV", "development")
    expect(emailProviderName()).toBe("folder")
    vi.stubEnv("NODE_ENV", "production")
    expect(emailProviderName()).toBe("cloudflare")
    vi.stubEnv("EMAIL_PROVIDER", "cloudflare-api")
    expect(emailProviderName()).toBe("cloudflare-api")
  })

  it("keeps Tany's mail and shops' mail on separate domains", () => {
    vi.stubEnv("EMAIL_ROOT_DOMAIN", "tany.in")
    expect(tanySender().email).toBe("hello@mail.tany.in")
    expect(shopSender("Copper Potz")).toEqual({ name: "Copper Potz", email: "orders@shops.tany.in" })
  })

  it("never lets a shop name break the From header", () => {
    expect(cleanName('Evil"\r\nBcc: x@y.z <a>')).toBe("Evil Bcc: x@y.z a")
    expect(cleanName("   ")).toBe("Tany")
  })

  it("normalises addresses and refuses what is not one", () => {
    expect(normalizeEmail("  Name@Example.COM ")).toBe("name@example.com")
    expect(normalizeEmail("not an email")).toBeNull()
    expect(normalizeEmail(42)).toBeNull()
  })
})

describe("Cloudflare answers", () => {
  it("retries only what a retry can fix, and remembers suppressed addresses", () => {
    expect(resultForCloudflareCode("E_RATE_LIMIT_EXCEEDED").kind).toBe("retry")
    expect(resultForCloudflareCode("E_EMAIL_SENDING_NOT_READY").kind).toBe("retry")
    expect(resultForCloudflareCode("E_RECIPIENT_SUPPRESSED").kind).toBe("suppressed")
    expect(resultForCloudflareCode("E_SENDER_DOMAIN_NOT_AVAILABLE").kind).toBe("failed")
  })

  it("binding: passes the email through and returns the message id", async () => {
    binding.send.mockResolvedValue({ messageId: "<1@shops.tany.in>" })
    expect(await cloudflareBindingProvider.send(email)).toEqual({ kind: "sent", messageId: "<1@shops.tany.in>" })
    expect(binding.send).toHaveBeenCalledWith(expect.objectContaining({ to: email.to, from: email.from, replyTo: email.replyTo, html: email.html, text: email.text }))
  })

  it("binding: reads coded errors, and never resends after an unclear failure", async () => {
    binding.send.mockRejectedValue(Object.assign(new Error("busy"), { code: "E_RATE_LIMIT_EXCEEDED" }))
    expect((await cloudflareBindingProvider.send(email)).kind).toBe("retry")
    binding.send.mockRejectedValue(new TypeError("missing name"))
    expect(await cloudflareBindingProvider.send(email)).toEqual({ kind: "failed", code: "invalid_message" })
    binding.send.mockRejectedValue(new Error("socket closed"))
    expect((await cloudflareBindingProvider.send(email)).kind).toBe("unknown")
  })

  describe("REST API", () => {
    beforeEach(() => {
      vi.stubEnv("CLOUDFLARE_EMAIL_API_TOKEN", "token")
      vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct")
    })
    const answer = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))

    it("sends the documented body and returns the message id", async () => {
      const fetch = answer(200, { success: true, errors: [], result: { message_id: "<2@shops.tany.in>" } })
      vi.stubGlobal("fetch", fetch)
      expect(await cloudflareApiProvider.send(email)).toEqual({ kind: "sent", messageId: "<2@shops.tany.in>" })
      const [url, init] = fetch.mock.calls[0]
      expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acct/email/sending/send")
      expect(init.headers.Authorization).toBe("Bearer token")
      const body = JSON.parse(init.body)
      expect(body.from).toEqual({ address: "orders@shops.tany.in", name: "Copper Potz" })
      expect(body.reply_to).toBe("owner@copperpotz.in")
    })

    it("maps throttling to retry and a suppressed address to suppressed", async () => {
      vi.stubGlobal("fetch", answer(429, { success: false, errors: [{ code: 10004 }] }))
      expect((await cloudflareApiProvider.send(email)).kind).toBe("retry")
      vi.stubGlobal("fetch", answer(400, { success: false, errors: [{ code: 10205 }] }))
      expect((await cloudflareApiProvider.send(email)).kind).toBe("suppressed")
      vi.stubGlobal("fetch", answer(403, { success: false, errors: [{ code: 10204 }] }))
      expect((await cloudflareApiProvider.send(email)).kind).toBe("failed")
    })

    it("treats no answer as unknown, so it is not sent twice", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")))
      expect((await cloudflareApiProvider.send(email)).kind).toBe("unknown")
    })

    it("refuses to run without a token", async () => {
      vi.stubEnv("CLOUDFLARE_EMAIL_API_TOKEN", "")
      expect(await cloudflareApiProvider.send(email)).toEqual({ kind: "failed", code: "not_configured" })
    })
  })
})

describe("the local folder", () => {
  it("writes the email to .emails/ without the recipient's address", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tany-email-"))
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(dir)
    try {
      expect((await folderProvider.send(email)).kind).toBe("sent")
      const files = readdirSync(path.join(dir, ".emails"))
      expect(files.some((f) => f.endsWith(".html"))).toBe(true)
      const txt = readFileSync(path.join(dir, ".emails", files.find((f) => f.endsWith(".txt"))!), "utf8")
      expect(txt).toContain("Subject: Hello")
      expect(txt).not.toContain(email.to)
    } finally {
      cwd.mockRestore()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("templates", () => {
  it.each(Object.keys(TEMPLATES) as TemplateKey[])("%s renders as HTML and plain text from its sample values", async (key) => {
    const out = await renderEmail(key, previewProps(key))
    expect(out.subject.length).toBeGreaterThan(5)
    expect(out.subject).not.toMatch(/undefined|null|NaN/)
    expect(out.html).toMatch(/^<!DOCTYPE html/i)
    expect(out.html).not.toMatch(/undefined|NaN|\[object Object\]/)
    expect(out.text.length).toBeGreaterThan(40)
    // Light only: mail apps that invert colours on their own make brand colours unreadable.
    expect(out.html).toContain('name="color-scheme" content="light"')
  })

  it("puts Unsubscribe on offers and product news, and only there", async () => {
    for (const key of Object.keys(TEMPLATES) as TemplateKey[]) {
      const { html } = await renderEmail(key, previewProps(key))
      expect(html.includes(">Unsubscribe<"), key).toBe(key === "shop-offer" || key === "whats-new")
    }
  })

  it("renders the team invitation as HTML and plain text", async () => {
    const out = await renderEmail("team-invite", {
      brand: { name: "Tany" },
      businessName: "Copper Potz",
      manager: true,
      link: "https://app.tany.in/invite/abc",
      expiresOn: "1 January 2027",
    })
    expect(out.subject).toBe("You're invited to join Copper Potz on Tany")
    expect(out.html).toContain("https://app.tany.in/invite/abc")
    expect(out.html).toContain("Copper Potz")
    expect(out.text).toContain("as a manager")
    expect(out.text).toContain("https://app.tany.in/invite/abc")
  })

  it("uses the shop's colour, and falls back to Tany red for a bad one", async () => {
    const shop = await renderEmail("test", { brand: { name: "Copper Potz", color: "#7c2d12" }, sentAt: "now" })
    expect(shop.html).toContain("#7c2d12")
    const bad = await renderEmail("test", { brand: { name: "X", color: "red;}" }, sentAt: "now" })
    expect(bad.html).not.toContain("red;}")
  })

  it("keeps line breaks out of the subject", async () => {
    const out = await renderEmail("test", { brand: { name: "A\r\nBcc: x@y.z" }, sentAt: "now" })
    expect(out.subject).not.toMatch(/[\r\n]/)
  })
})

"use client"

import { Copy01Icon, Download01Icon, Facebook01Icon, InstagramIcon, QrCodeIcon, Share08Icon, WhatsappIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { downloadFile, fileName, qrCanvas, canvasFile } from "@/components/share/media"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { type ShareChannel, facebookShareUrl, shareMessage, trackedLink, whatsappShareUrl } from "@/lib/share/links"
import { toast } from "@/lib/toast"

const CHANNELS: { channel: ShareChannel; label: string; icon: IconSvgElement }[] = [
  { channel: "whatsapp", label: "WhatsApp", icon: WhatsappIcon },
  { channel: "instagram", label: "Instagram", icon: InstagramIcon },
  { channel: "facebook", label: "Facebook", icon: Facebook01Icon },
]

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(done)
  } catch {
    toast.message(text) // clipboard blocked: show the text so it can be copied by hand
  }
}

/** Copies without waiting, so the tap can still open a window or the share menu afterwards. */
const copyQuietly = (text: string) => navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false)

const openTab = (url: string) => window.open(url, "_blank", "noopener,noreferrer")

/**
 * The share buttons. Every app gets its own tagged copy of the link. `file` is the picture to attach: it has to be ready before
 * the tap, because browsers only open the share menu straight after one.
 */
export function ShareChannels({ title, url, caption, file, preparing = false, disabled = false }: { title: string; url: string; caption: string; file: File | null; preparing?: boolean; disabled?: boolean }) {
  const messageFor = (channel: ShareChannel) => shareMessage(caption, trackedLink(url, channel))
  const withFile = (text: string): ShareData | null => {
    const data: ShareData | null = file ? { title, text, files: [file] } : null
    return data && navigator.canShare?.(data) ? data : null
  }

  async function menu(data: ShareData, fallback: () => void) {
    try {
      await navigator.share(data)
    } catch (e) {
      if ((e as Error).name !== "AbortError") fallback()
    }
  }

  function send(channel: ShareChannel) {
    const message = messageFor(channel)
    if (channel === "facebook") {
      // Facebook accepts only the link, so the caption is copied for pasting into the post.
      void copyQuietly(message).then((ok) => ok && toast.message("Caption copied. Paste it into your Facebook post."))
      openTab(facebookShareUrl(trackedLink(url, "facebook")))
      return
    }
    const data = withFile(message)
    if (channel === "whatsapp") {
      // A WhatsApp link can carry text only; the picture goes through the phone's share menu.
      const asText = () => {
        openTab(whatsappShareUrl(message))
        if (file) toast.message("WhatsApp opened with your message. To send the picture too, download it and attach it.")
      }
      if (data) void menu(data, asText)
      else asText()
      return
    }
    // Instagram takes only the picture from a share and drops the text, so the caption is copied first.
    void copyQuietly(message).then((ok) => ok && toast.message("Caption copied. In Instagram, paste it into the caption box."))
    if (data) void menu(data, () => toast.message("Download the picture and post it in Instagram."))
    else {
      if (file) downloadFile(file)
      toast.message("Post the downloaded picture from your phone or Instagram on the web.")
    }
  }

  async function downloadQr() {
    try {
      downloadFile(await canvasFile(await qrCanvas(url, 1200), fileName(`${title} qr`, "png"), "image/png"))
    } catch {
      toast.error("Could not make the QR code.")
    }
  }

  const waiting = disabled || preparing
  const canMenu = typeof navigator !== "undefined" && typeof navigator.share === "function"

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {CHANNELS.map(({ channel, label, icon }) => (
          <Button key={channel} variant="outline" className="h-auto flex-col gap-2 py-3" disabled={disabled || (preparing && channel !== "facebook")} onClick={() => send(channel)}>
            <HugeiconsIcon icon={icon} strokeWidth={2} className="size-5 text-primary" />
            <span className="text-xs">{label}</span>
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input readOnly value={disabled ? "" : url} placeholder="Your link appears here" aria-label="Link" onFocus={(e) => e.currentTarget.select()} />
        <Button variant="outline" disabled={disabled} onClick={() => void copy(url, "Link copied.")}>
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
          Copy
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => void copy(shareMessage(caption, url), "Caption and link copied.")}>
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
          Copy caption
        </Button>
        {file ? (
          <Button variant="ghost" size="sm" disabled={waiting} onClick={() => downloadFile(file)}>
            <HugeiconsIcon icon={Download01Icon} strokeWidth={2} data-icon="inline-start" />
            Download picture
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => void downloadQr()}>
          <HugeiconsIcon icon={QrCodeIcon} strokeWidth={2} data-icon="inline-start" />
          Download QR code
        </Button>
        {canMenu ? (
          <Button variant="ghost" size="sm" disabled={waiting} onClick={() => void menu(withFile(shareMessage(caption, url)) ?? { title, text: shareMessage(caption, url) }, () => void copy(shareMessage(caption, url), "Caption and link copied."))}>
            <HugeiconsIcon icon={Share08Icon} strokeWidth={2} data-icon="inline-start" />
            More apps
          </Button>
        ) : null}
      </div>
    </div>
  )
}

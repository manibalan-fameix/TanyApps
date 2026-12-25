// Browser only: loading pictures that may be drawn on a poster, and turning a poster or QR code into a file.
import QRCode from "qrcode"

import { mediaKeyOf } from "@/lib/share/links"

/** A photo as a drawable image, or null if it cannot be read. */
export async function loadPhoto(url: string): Promise<ImageBitmap | null> {
  const key = mediaKeyOf(url)
  // Our own origin first: R2's public address blocks cross-origin reads unless the bucket has a CORS policy.
  for (const source of key ? [`/api/media/${key}`, url] : [url]) {
    try {
      const res = await fetch(source)
      if (res.ok) return await createImageBitmap(await res.blob(), { imageOrientation: "from-image" })
    } catch {
      // try the next address
    }
  }
  return null
}

export async function qrCanvas(text: string, size = 640): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas")
  await QRCode.toCanvas(canvas, text, { width: size, margin: 1, errorCorrectionLevel: "M" })
  return canvas
}

export function canvasFile(canvas: HTMLCanvasElement, name: string, type: "image/jpeg" | "image/png" = "image/jpeg"): Promise<File> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type })) : reject(new Error("Could not make the picture"))), type, 0.92),
  )
}

/** Re-encodes a loaded photo as a JPEG file that apps accept from the share menu. */
export async function photoFile(photo: ImageBitmap, name: string): Promise<File> {
  const canvas = document.createElement("canvas")
  canvas.width = photo.width
  canvas.height = photo.height
  canvas.getContext("2d")?.drawImage(photo, 0, 0)
  return canvasFile(canvas, name)
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement("a"), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const fileName = (text: string, ext: string) => `${text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "post"}.${ext}`

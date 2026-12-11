import type { Metadata, Viewport } from "next"
import { Noto_Sans_Devanagari, Noto_Sans_Kannada, Noto_Sans_Malayalam, Noto_Sans_Tamil, Noto_Sans_Telugu, Space_Grotesk } from "next/font/google"

import "./globals.css"
import { cn } from "@/lib/utils"

const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-latin" })
// Indian scripts, behind Space Grotesk in --font-sans (globals.css). Not preloaded: the browser fetches one only when a page shows its letters.
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-tamil", preload: false })
const malayalam = Noto_Sans_Malayalam({ subsets: ["malayalam"], variable: "--font-malayalam", preload: false })
const telugu = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-telugu", preload: false })
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kannada", preload: false })
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", preload: false })
const fontVariables = [spaceGrotesk, tamil, malayalam, telugu, kannada, devanagari].map((f) => f.variable)

// The dashboard manifest is a static file (public/manifest.webmanifest), served without running the Worker.
export const metadata: Metadata = { title: "Tanyverse", manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "Tanyverse", statusBarStyle: "default" }, formatDetection: { telephone: false } }
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }

// Root layout is theme-neutral. The admin layout adds next-themes; tenant pages get the
// dealer's tokens from their own layout, so buyers never see a dark-mode switch.
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("antialiased", "font-sans", fontVariables)}>
      <body>{children}</body>
    </html>
  )
}

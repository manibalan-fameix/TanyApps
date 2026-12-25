import type { NextConfig } from "next"

import { cspReportOnly } from "./lib/security/csp.ts"

/**
 * Baseline response headers for every route. The Content-Security-Policy is REPORT-ONLY (lib/security/csp.ts): the pages load maps, Razorpay
 * checkout and Firebase auth, and an enforced policy written from the code alone could break them, so it only reports until the reports
 * from real journeys on staging and production are clean (see docs/architecture/SECURITY_AND_TENANCY.md).
 * Camera, microphone and location stay allowed for our own origin because photo capture, voice notes and rider tracking use them.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=15552000" },
  // Report-only: browsers tell /api/t/csp-report what they would block and block nothing. Enforce only after the reports stay quiet.
  { key: "Content-Security-Policy-Report-Only", value: cspReportOnly() },
]

const nextConfig: NextConfig = {
  // The e2e run uses its own build dir so it never fights a dev server you already have open.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The dev badge covers the app bar's title and back arrow on a phone. Build errors still show.
  devIndicators: false,
  // Dev only: lets a phone on the same Wi-Fi load dev assets and HMR from the Mac's LAN IP, or from a dev server reached over
  // Tailscale (no effect in production builds). dev.tany.in is a tany.in name pointed at 127.0.0.1 in /etc/hosts, so
  // Razorpay accepts test payments; without it here the dev server withholds its scripts and no page hydrates.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "100.*.*.*", "**.nip.io", "**.ts.net", "**.localtest.me", "dev.tany.in", "**.dev.tany.in"],
  // The Cloudflare (workerd) bundle resolves pg's socket shim through this condition; tracing
  // would otherwise keep only the empty Node stub and the bundle step fails.
  outputFileTracingIncludes: { "/*": ["./node_modules/pg-cloudflare/**/*"] },
  // /login serves HTML to navigations and an RSC payload to router fetches from the same URL. If an edge cache
  // stores the payload, iOS browsers download it as "login.txt" instead of rendering the page.
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        source: "/login",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Vary", value: "rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch, Accept" },
        ],
      },
    ]
  },
  // @react-email/render loads prettier only for `pretty`, which we never use; without this the Worker carries all of prettier (4.8 MB).
  turbopack: {
    resolveAlias: {
      "prettier/standalone": "./lib/email/no-prettier.ts",
      "prettier/plugins/html": "./lib/email/no-prettier.ts",
    },
  },
  experimental: {
    // Marks this app as kept on the latest security-patched Next.js release by the agent upgrade flow.
    agentUpgrade: "security",
    // Plate photos travel to the OCR action as base64. Photos and video go straight to storage.
    serverActions: { bodySizeLimit: "2mb" },
  },
}

export default nextConfig

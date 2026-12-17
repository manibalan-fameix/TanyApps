"use client"

import { useId } from "react"

import { cn } from "@/lib/utils"

/**
 * The free-delivery scene in the cart preview: a delivery scooter riding down a road, in isometric 3D. The solids are side profiles
 * pushed out to a width and shaded by the way each surface faces, then drawn as one small SVG; only the theme's colours are used.
 */
type P = [l: number, h: number]

const mix = (c: string, t: number) => `color-mix(in oklab, ${c}, ${t < 0 ? "black" : "white"} ${Math.min(Math.abs(t), 90).toFixed(1)}%)`
/** Tany's own red, the same in every shop: the scooter in the logo's red, the rider and box a shade deeper. */
const BRAND = "color-mix(in oklab, var(--brand), black 14%)"
const BODY = "var(--brand)"
const DARK = "color-mix(in oklab, var(--brand), black 76%)"
const SKIN = "color-mix(in oklab, var(--logo-tanymotos-fg), white 22%)"
const LAMP = "color-mix(in oklab, var(--logo-tanymotos-fg), var(--logo-tanygarage-fg) 40%)"
const TYRE = "color-mix(in oklab, var(--foreground), var(--background) 16%)"
const RIM = "color-mix(in oklab, var(--brand), white 88%)"

/** Where a point is drawn: `l` runs back along the scooter, `w` across it towards the viewer, `h` up. */
const at = (l: number, w: number, h: number) => [(l + w) * 0.866, (w - l) * 0.5 - h] as const
const pt = (l: number, w: number, h: number) => at(l, w, h).map((v) => v.toFixed(2)).join(" ")
/** The plane of the scooter's side at width `w`, so circles and lines on it can be drawn flat. */
const side = (w: number, l = 0, h = 0) => `matrix(0.866 -0.5 0 -1 ${at(l, w, h).map((v) => v.toFixed(2)).join(" ")})`

/** Points of an arc in degrees; 0 is the rear, 90 is up. */
const arc = (l: number, h: number, r: number, from: number, to: number, n = 14): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180
    return [l + r * Math.cos(a), h + r * Math.sin(a)]
  })

/** A side profile (anticlockwise) pushed out from `w0` to `w1`. */
function Solid({ profile, w0, w1, colour, edge = -13 }: { profile: P[]; w0: number; w1: number; colour: string; /** How much darker or lighter the side is. */ edge?: number }) {
  return (
    <>
      {profile.map(([l, h], i) => {
        const [l2, h2] = profile[(i + 1) % profile.length]
        const len = Math.hypot(l2 - l, h2 - h) || 1
        const [nl, nh] = [(h2 - h) / len, (l - l2) / len]
        if (nh - nl <= 0.01) return null
        const fill = mix(colour, nh * 13 + Math.max(-nl, 0) * 2 - Math.max(nl, 0) * 10)
        return <path key={i} d={`M${pt(l, w0, h)} L${pt(l, w1, h)} L${pt(l2, w1, h2)} L${pt(l2, w0, h2)} Z`} fill={fill} stroke={fill} strokeWidth={0.35} />
      })}
      <path d={`M${profile.map(([l, h]) => pt(l, w1, h)).join(" L")} Z`} fill={mix(colour, edge)} />
    </>
  )
}

const box = (l0: number, l1: number, h0: number, h1: number): P[] => [[l0, h0], [l1, h0], [l1, h1], [l0, h1]]

function Wheel({ l }: { l: number }) {
  return (
    <>
      <Solid profile={arc(l, 10, 10, 0, 350, 35)} w0={-4} w1={4} colour={TYRE} edge={-18} />
      <g transform={side(4, l, 10)}>
        <circle r={7} fill={RIM} />
        <g className="delivery-wheel">
          {[0, 72, 144, 216, 288].map((a) => (
            <rect key={a} x={-0.9} y={0} width={1.8} height={6.6} rx={0.9} fill={mix(BRAND, 52)} transform={`rotate(${a})`} />
          ))}
        </g>
        <circle r={2.4} fill={mix(BRAND, -30)} />
      </g>
    </>
  )
}

/** A rounded arm or leg through some points: a base, and a soft light along its upper left. */
function Limb({ points, width, colour, blur }: { points: [number, number, number][]; width: number; colour: string; blur: string }) {
  const d = `M${points.map((p) => pt(...p)).join(" L")}`
  return (
    <>
      <path d={d} fill="none" stroke={mix(colour, -12)} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} transform={`translate(${-width * 0.13} ${-width * 0.1})`} fill="none" stroke={mix(colour, 14)} strokeWidth={width * 0.5} strokeLinecap="round" strokeLinejoin="round" filter={`url(#${blur})`} />
    </>
  )
}

const REAR: P[] = [[33, 13], [66, 13], ...arc(60, 27, 12, 0, 80, 10), [36, 39], ...arc(36, 36, 3, 90, 180, 5)]
const SHIELD: P[] = [[1, 15], [7, 15], [16, 51], ...arc(13.5, 52.5, 2.6, 0, 180, 8)]
const FENDER: P[] = [...arc(0, 10, 14, 28, 172, 22), ...arc(0, 10, 11.4, 172, 28, 22)]

function Scooter({ id }: { id: string }) {
  const blur = `${id}soft`
  return (
    <>
      <Wheel l={54} />
      <Solid profile={box(8, 40, 12, 16)} w0={-8} w1={8} colour={DARK} edge={-8} />
      <Solid profile={REAR} w0={-10} w1={10} colour={BODY} />
      {/* The curved panel over the rear wheel. */}
      <g transform={side(10)}>
        <path d={`M${arc(54, 13, 15, 180, 20, 18).map(([l, h]) => `${l.toFixed(2)} ${h.toFixed(2)}`).join(" L")}`} fill="none" stroke={mix(BODY, 30)} strokeWidth={1.4} strokeLinecap="round" />
        <path d={`M${arc(54, 13, 13.6, 180, 0, 18).map(([l, h]) => `${l.toFixed(2)} ${h.toFixed(2)}`).join(" L")} Z`} fill={mix(BODY, -4)} />
      </g>
      <Solid profile={[[30, 39], [62, 39], ...arc(60, 41, 2.5, 0, 90, 5), ...arc(32, 41, 2.5, 90, 180, 5)]} w0={-8} w1={8} colour={DARK} edge={-8} />

      {/* The delivery box: body, pale band, lid. */}
      <Solid profile={box(49, 77, 43, 64)} w0={-14} w1={14} colour={BRAND} edge={-14} />
      <Solid profile={box(48.6, 77.4, 62, 65.5)} w0={-14.4} w1={14.4} colour={mix(BODY, 62)} edge={-9} />
      <Solid profile={box(48, 78, 65.5, 71)} w0={-15} w1={15} colour={BRAND} edge={-10} />
      <path d={`M${pt(50, 14.1, 60)} L${pt(50, 14.1, 45)}`} stroke={mix(BRAND, 18)} strokeWidth={0.5} />
      {/* A plain parcel-smile mark on the box's side. */}
      <g transform={side(14.1, 63, 52.5)}>
        <path d="M-6 1.5 Q0 -5.5 6 1.5" fill="none" stroke="var(--background)" strokeWidth={2} strokeLinecap="round" />
        <path d="M-5 6 V5 M5 6 V5" stroke="var(--background)" strokeWidth={2.2} strokeLinecap="round" />
      </g>

      {/* The rider, far side first. */}
      <Limb points={[[40, -5, 45], [23, -6, 43], [23, -6, 22]]} width={10.5} colour={mix(BRAND, -10)} blur={blur} />
      <Limb points={[[24, -6, 19], [18, -6, 18]]} width={7.5} colour={DARK} blur={blur} />
      <Limb points={[[38, -11, 66], [27, -13, 59]]} width={9.5} colour={BRAND} blur={blur} />
      <path
        d={`M${pt(40, -10, 44)} C${pt(38, -14, 54)} ${pt(38, -15, 66)} ${pt(37, -9, 71)} C${pt(37, -4, 74)} ${pt(37, 4, 74)} ${pt(38, 9, 71)} C${pt(39, 15, 66)} ${pt(40, 13, 54)} ${pt(41, 10, 43)} C${pt(38, 5, 40)} ${pt(38, -5, 40)} ${pt(40, -10, 44)} Z`}
        fill={`url(#${id}shirt)`}
      />
      <Limb points={[[41, 6, 45], [23, 7, 43], [23, 7, 22]]} width={11} colour={BRAND} blur={blur} />
      <Limb points={[[24, 7, 18.5], [17, 7, 17.5]]} width={8} colour={DARK} blur={blur} />

      <Wheel l={0} />
      <Solid profile={FENDER} w0={-6} w1={6} colour={BODY} edge={-10} />
      <Solid profile={SHIELD} w0={-11} w1={11} colour={BODY} edge={-16} />
      {/* The nose of the fender, rounded out from the shield. */}
      <path d={`M${pt(1, -6, 20)} C${pt(-6, -6, 27)} ${pt(-13, -5, 24)} ${pt(-14, -5, 15)} L${pt(-14, 6, 14)} C${pt(-13, 6, 24)} ${pt(-6, 6, 30)} ${pt(4, 6, 30)} Z`} fill={`url(#${id}nose)`} />
      <ellipse cx={at(7, 0, 43)[0]} cy={at(7, 0, 43)[1]} rx={5} ry={5.9} fill={mix(BODY, -24)} transform={`rotate(-24 ${at(7, 0, 43).join(" ")})`} />
      <ellipse cx={at(6.4, -0.2, 43)[0]} cy={at(6.4, -0.2, 43)[1]} rx={3.7} ry={4.5} fill={`url(#${id}lamp)`} transform={`rotate(-24 ${at(6.4, 0, 43).join(" ")})`} />

      {/* Handlebar and dashboard. */}
      <path d={`M${pt(14, -15, 58)} L${pt(16, 0, 55)} L${pt(14, 15, 58)}`} fill="none" stroke={mix(DARK, 12)} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      <Solid profile={box(12, 18, 53, 57)} w0={-5} w1={5} colour={DARK} />

      <Limb points={[[27, -13, 59], [16, -13.5, 59]]} width={6.6} colour={SKIN} blur={blur} />
      <circle cx={at(14.5, -13.5, 59)[0]} cy={at(14.5, -13.5, 59)[1]} r={4} fill={mix(SKIN, 6)} />

      {/* Head and helmet. */}
      <path d={`M${pt(38, -2, 74)} L${pt(38, 1, 74)}`} stroke={mix(SKIN, -18)} strokeWidth={5} strokeLinecap="round" />
      <g transform={`translate(${at(36, 0, 85).map((v) => v.toFixed(2)).join(" ")})`}>
        <path d="M-8 6 Q-7 12.5 -1 13 Q5 13 7 8 Z" fill={mix(SKIN, -6)} />
        <path d="M-13.2 2 C-14.5 -9 -7 -14.5 0.5 -14.5 C9 -14.5 14.6 -8 14 0.5 C13.6 5 12 8 9.5 10 L7 4.5 Q-3 8 -12 5.5 Z" fill={`url(#${id}helmet)`} />
        <path d="M-13.4 0.5 Q-2 5.5 9.6 -0.5 Q11 4 7.6 8.6 Q-2 13.6 -10.4 9 Q-13.4 5.5 -13.4 0.5 Z" fill={`url(#${id}visor)`} />
        <path d="M-10.6 3.6 Q-6 5.6 -2.6 5.6 L-4.4 10 Q-8.6 9.4 -9.6 7.4 Z" fill="var(--background)" opacity={0.16} />
        <circle cx={10.4} cy={1.6} r={2} fill={mix(BRAND, 24)} />
        <path d="M-8 -7.5 Q-4.5 -11.8 1.5 -12" fill="none" stroke="var(--background)" strokeWidth={1.8} strokeLinecap="round" opacity={0.6} />
      </g>

      <Limb points={[[39, 12, 66], [28, 15, 58.5]]} width={10.5} colour={BRAND} blur={blur} />
      <Limb points={[[28, 15, 58.5], [16, 14, 59]]} width={7} colour={SKIN} blur={blur} />
      <path d={`M${pt(15, 13, 58.5)} L${pt(15, 19, 58.5)}`} stroke={DARK} strokeWidth={3} strokeLinecap="round" />
      <circle cx={at(14.5, 14, 59)[0]} cy={at(14.5, 14, 59)[1]} r={4.3} fill={mix(SKIN, 8)} />
    </>
  )
}

function Tree({ id }: { id: string }) {
  return (
    <>
      <ellipse cx={4} cy={1} rx={12} ry={4} fill="var(--foreground)" opacity={0.08} />
      <rect x={-1.6} y={-9} width={3.2} height={10} rx={1.4} fill={mix("var(--logo-tanymotos)", 18)} />
      <path d="M0 -26 L10.5 -10 Q0 -4.5 -10.5 -10 Z" fill={`url(#${id}leaf)`} />
      <path d="M0 -38 L8 -20 Q0 -15.5 -8 -20 Z" fill={`url(#${id}leaf)`} />
    </>
  )
}

const ROAD = "M430 52 C350 54 270 82 200 122 S80 196 30 262"

export function DeliveryScene({ className }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  return (
    <svg aria-hidden viewBox="96 4 224 176" className={cn("block", className)}>
      <defs>
        <filter id={`${id}soft`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.1" /></filter>
        <filter id={`${id}shade`} x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="5" /></filter>
        <linearGradient id={`${id}shirt`} x1="0" y1="0" x2="1" y2="0.6"><stop stopColor={mix(BODY, 6)} /><stop offset="1" stopColor={mix(BRAND, -6)} /></linearGradient>
        <linearGradient id={`${id}nose`} x1="0" y1="0" x2="1" y2="0.4"><stop stopColor={mix(BODY, 22)} /><stop offset="1" stopColor={mix(BODY, -10)} /></linearGradient>
        <linearGradient id={`${id}leaf`} x1="0" y1="0" x2="1" y2="0"><stop offset="0.45" stopColor={mix("var(--success)", 26)} /><stop offset="0.55" stopColor={mix("var(--success)", 4)} /></linearGradient>
        <radialGradient id={`${id}helmet`} cx="0.34" cy="0.22" r="0.9"><stop stopColor={mix(BRAND, 36)} /><stop offset="0.5" stopColor={BRAND} /><stop offset="1" stopColor={mix(BRAND, -24)} /></radialGradient>
        <linearGradient id={`${id}visor`} x1="0" y1="0" x2="0.6" y2="1"><stop stopColor={mix(DARK, -55)} /><stop offset="1" stopColor={mix(DARK, -20)} /></linearGradient>
        <radialGradient id={`${id}lamp`} cx="0.4" cy="0.35" r="0.8"><stop stopColor={mix(LAMP, 40)} /><stop offset="1" stopColor={LAMP} /></radialGradient>
        <linearGradient id={`${id}fade`} gradientUnits="userSpaceOnUse" x1="98" y1="0" x2="316" y2="0"><stop stopColor="white" stopOpacity="0" /><stop offset="0.4" stopColor="white" /><stop offset="0.62" stopColor="white" /><stop offset="0.98" stopColor="white" stopOpacity="0" /></linearGradient>
        <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="204"><rect width="400" height="204" fill={`url(#${id}fade)`} /></mask>
        <linearGradient id={`${id}low`} x1="0" y1="0" x2="0" y2="1"><stop offset="0.58" stopColor="white" /><stop offset="0.86" stopColor="white" stopOpacity="0" /></linearGradient>
        <mask id={`${id}floor`} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="204"><rect width="400" height="204" fill={`url(#${id}low)`} /></mask>
      </defs>

      <g mask={`url(#${id}floor)`}>
      <g mask={`url(#${id}mask)`} fill="none">
        {[[118, "var(--border)"], [114, "var(--card)"], [110, "var(--border)"], [105, "var(--card)"], [101, "color-mix(in oklab, var(--muted), var(--foreground) 6%)"]].map(([w, c]) => (
          <path key={w} d={ROAD} stroke={c as string} strokeWidth={w} />
        ))}
        <path d={ROAD} className="delivery-lane" stroke="var(--card)" strokeWidth={6} strokeDasharray="20 28" />
      </g>
      </g>

      {/* Trees pass on the far side of the road. */}
      <g className="delivery-tree"><Tree id={id} /></g>
      <g className="delivery-tree"><g transform="scale(0.78)"><Tree id={id} /></g></g>

      <ellipse cx={206} cy={134} rx={50} ry={17} transform="rotate(-28 206 134)" fill="var(--foreground)" opacity={0.22} filter={`url(#${id}shade)`} />
      <g transform="translate(172 152) scale(1.18)">
        <g className="delivery-bike"><Scooter id={id} /></g>
      </g>
    </svg>
  )
}

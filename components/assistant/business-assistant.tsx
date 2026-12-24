"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { AiMagicIcon, ArrowExpand01Icon, Cancel01Icon, Mic01Icon, SendHorizontalIcon, StopIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { buttonVariants } from "@/components/ui/button"
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { ShimmeringText } from "@/components/ui/shimmering-text"
import { askAssistant, runProposal } from "@/lib/assistant/actions"
import type { AssistantAction, Proposal } from "@/lib/assistant/tools"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

type Lang = "en" | "ta" | "hi"
const LANGS: { key: Lang; label: string; speech: string }[] = [
  { key: "en", label: "English", speech: "en-IN" },
  { key: "ta", label: "தமிழ்", speech: "ta-IN" },
  { key: "hi", label: "हिन्दी", speech: "hi-IN" },
]
const SUGGESTIONS: Record<Lang, string[]> = {
  en: ["How was business today?", "Which items are running low?", "Show orders waiting for me", "Who are my top customers this month?"],
  ta: ["இன்று விற்பனை எப்படி?", "எந்த பொருட்கள் குறைவாக உள்ளன?", "காத்திருக்கும் ஆர்டர்கள் என்ன?", "இந்த மாதம் அதிகம் வாங்கியவர்கள் யார்?"],
  hi: ["आज बिक्री कैसी रही?", "कौन से आइटम कम हैं?", "कौन से ऑर्डर बाकी हैं?", "इस महीने के टॉप ग्राहक कौन हैं?"],
}
/** What the voice says in place of a customer code: names never leave the vendor's screen. */
const SOMEONE: Record<Lang, string> = { en: "this customer", ta: "இந்த வாடிக்கையாளர்", hi: "यह ग्राहक" }
/** The small label on a confirm card, like Jarvis's "#87 TanyEats". */
const CARD_LABEL: Record<AssistantAction["kind"], string> = {
  order_status: "Order", payment_paid: "Payment", availability: "Product", stock_adjust: "Stock", stock_start: "Stock", price: "Price", coupon_create: "Coupon", coupon_active: "Coupon",
}

/** "Good evening" in India time, in the chosen language. */
function greeting(lang: Lang): string {
  if (lang === "ta") return "வணக்கம்"
  if (lang === "hi") return "नमस्ते"
  const hour = Number(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }))
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
}

type CardState = "open" | "running" | "done" | "dismissed"
type Turn = { id: number; role: "user" | "assistant"; text: string; proposals?: (Proposal & { state: CardState })[]; failed?: boolean }

const TAG = /\[(C:[0-9a-z]{1,5})\]/g

// ---------- spoken words (Jarvis's karaoke) ----------

type Word = { text: string; weight: number; name: boolean }

/** The reply as words, with each customer code swapped for the name only this screen knows. Longer words take longer to say. */
function wordsOf(text: string, people: Record<string, string>): Word[][] {
  return text.split(/\n+/).filter((l) => l.trim()).map((line) =>
    line.split(TAG).flatMap((part, i) => {
      const name = i % 2 === 1
      const shown = name ? (people[part] ?? "a customer") : part
      return shown.split(/\s+/).filter(Boolean).map((w) => ({ text: w, name, weight: w.replace(/[^\p{L}\p{N}]/gu, "").length + 1 + (/[,;:]$/.test(w) ? 1.5 : /[.!?]$/.test(w) ? 2.5 : 0) }))
    }),
  )
}

/** Tozy's answer drawn like Jarvis's SpokenText: light type, and while it is read aloud the word being said is lit in cyan. */
function SpokenAnswer({ text, people, live, progress, failed, full }: { text: string; people: Record<string, string>; live: boolean; progress: () => number | null; failed?: boolean; full?: boolean }) {
  const lines = useMemo(() => wordsOf(text, people), [text, people])
  const flat = useMemo(() => lines.flat(), [lines])
  const [now, setNow] = useState(-1)

  useEffect(() => {
    if (!live) return
    const total = flat.reduce((n, w) => n + w.weight, 0)
    let frame = 0
    const tick = () => {
      const f = progress()
      if (f !== null) {
        let run = 0
        let at = flat.length - 1
        for (let i = 0; i < flat.length; i++) { run += flat[i].weight; if (f * total < run) { at = i; break } }
        setNow((w) => (w === at ? w : at))
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); setNow(-1) }
  }, [live, flat, progress])

  let k = 0
  return (
    <div className={cn("w-full text-left leading-relaxed font-light", full ? "text-lg sm:text-xl 2xl:text-2xl" : "text-base sm:text-lg", failed && "text-red-600 dark:text-red-300")}>
      {lines.map((words, li) => (
        <p key={li} className="mb-3 last:mb-0">
          {words.map((w) => {
            const i = k++
            const active = live && now >= 0
            return (
              <span key={i} className={cn("transition-colors duration-150", w.name && "font-medium text-foreground underline decoration-cyan-500/30 decoration-dotted underline-offset-4", active ? (i < now ? "text-foreground/90" : i > now ? "text-foreground/35" : "rounded bg-cyan-400/20 px-0.5") : !failed && !w.name && "text-foreground/90")}>
                {w.text}{" "}
              </span>
            )
          })}
        </p>
      ))}
    </div>
  )
}

// ---------- voice ----------

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const recognitionClass = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/**
 * Plays the streamed 16-bit PCM from /api/assistant/speak as it arrives, and falls back to the phone's own voice.
 * `progress()` says how far through the answer the voice is (0 to 1), for the word highlight.
 */
function useSpeaker() {
  const audio = useRef<AudioContext | null>(null)
  const stopRef = useRef<() => void>(() => {})
  const clock = useRef<() => number | null>(() => null)
  const [speakingId, setSpeakingId] = useState<number | null>(null)

  const stop = () => {
    stopRef.current()
    stopRef.current = () => {}
    clock.current = () => null
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel()
    setSpeakingId(null)
  }

  const fallback = (id: number, text: string, lang: Lang) => {
    if (typeof speechSynthesis === "undefined") return setSpeakingId(null)
    const u = new SpeechSynthesisUtterance(text)
    u.lang = LANGS.find((l) => l.key === lang)!.speech
    let char = 0
    u.onboundary = (e) => { char = e.charIndex }
    clock.current = () => char / Math.max(1, text.length)
    u.onend = () => setSpeakingId((s) => (s === id ? null : s))
    speechSynthesis.speak(u)
  }

  const say = async (id: number, text: string, lang: Lang) => {
    stop()
    setSpeakingId(id)
    const ctrl = new AbortController()
    let cancelled = false
    const sources: AudioBufferSourceNode[] = []
    stopRef.current = () => {
      cancelled = true
      ctrl.abort()
      sources.forEach((s) => { try { s.stop() } catch {} })
    }
    // Until all the audio has arrived its length is a guess: about 14 characters a second in English, slower in Tamil and Hindi.
    const guess = text.length / (lang === "en" ? 14 : 10)
    try {
      const res = await fetch("/api/assistant/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang }), signal: ctrl.signal })
      if (!res.ok || !res.body) throw new Error("no audio")
      const rate = Number(res.headers.get("x-sample-rate")) || 24_000
      const ac = (audio.current ??= new AudioContext())
      if (ac.state === "suspended") await ac.resume()
      const start = ac.currentTime + 0.05
      let at = start
      let complete = false
      clock.current = () => Math.max(0, ac.currentTime - start) / (complete ? Math.max(0.1, at - start) : Math.max(guess, at - start))
      let carry: number | null = null
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done || cancelled) break
        // Samples are two bytes; a chunk can end half way through one.
        let bytes = value
        if (carry !== null) { const b = new Uint8Array(bytes.length + 1); b[0] = carry; b.set(bytes, 1); bytes = b; carry = null }
        if (bytes.length % 2) { carry = bytes[bytes.length - 1]; bytes = bytes.subarray(0, bytes.length - 1) }
        if (!bytes.length) continue
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
        const buf = ac.createBuffer(1, bytes.length / 2, rate)
        const ch = buf.getChannelData(0)
        for (let i = 0; i < ch.length; i++) ch[i] = view.getInt16(i * 2, true) / 32768
        const src = ac.createBufferSource()
        src.buffer = buf
        src.connect(ac.destination)
        at = Math.max(at, ac.currentTime)
        src.start(at)
        at += buf.duration
        sources.push(src)
      }
      complete = true
      if (cancelled) return
      const last = sources.at(-1)
      const finish = () => { clock.current = () => null; setSpeakingId((s) => (s === id ? null : s)) }
      if (last) last.onended = finish
      else finish()
    } catch {
      if (!cancelled) fallback(id, text, lang)
    }
  }

  const progress = useMemo(() => () => clock.current(), [])
  useEffect(() => () => { stopRef.current(); audio.current?.close().catch(() => {}) }, [])
  return { say, stop, speakingId, speaking: speakingId !== null, progress }
}

// ---------- Tozy: one conversation, shown in the side panel or as a full page ----------

/** Everything a Tozy conversation holds and does. Lives outside the screen, so closing the panel keeps the conversation. */
function useTozy(enabled: boolean, active: boolean) {
  const router = useRouter()
  const [turns, setTurns] = useState<Turn[]>([])
  const [people, setPeople] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)
  const [lang, setLang] = useState<Lang>("en")
  const [voiceOn, setVoiceOn] = useState(true)
  const [listening, setListening] = useState(false)
  const nextId = useRef(0)
  const rec = useRef<Recognition | null>(null)
  const speaker = useSpeaker()
  const canListen = recognitionClass() !== null

  const ask = async (question: string, spoken: boolean) => {
    const q = question.trim()
    if (!q || busy) return
    speaker.stop()
    const mine: Turn = { id: nextId.current++, role: "user", text: q }
    const history = [...turns, mine].filter((t) => !t.failed).map((t) => ({ role: t.role, content: t.text.slice(0, 1000) }))
    setTurns((all) => [...all, mine])
    setDraft("")
    setBusy(true)
    const res = await askAssistant(history).catch(() => ({ ok: false as const, error: "Could not reach Tozy. Check your connection." }))
    setBusy(false)
    if (!res.ok) {
      setTurns((all) => [...all, { id: nextId.current++, role: "assistant", text: res.error, failed: true }])
      return
    }
    const id = nextId.current++
    setPeople((p) => ({ ...p, ...res.people }))
    setTurns((all) => [...all, { id, role: "assistant", text: res.reply, proposals: res.proposals.map((p) => ({ ...p, state: "open" as const })) }])
    if (spoken && voiceOn) void speaker.say(id, res.reply.replace(TAG, SOMEONE[lang]), lang)
  }

  const listen = () => {
    if (listening) return rec.current?.stop()
    const Rec = recognitionClass()
    if (!Rec) return
    speaker.stop()
    const r = new Rec()
    r.lang = LANGS.find((l) => l.key === lang)!.speech
    r.interimResults = true
    r.continuous = false
    let heard = ""
    r.onresult = (e) => {
      heard = Array.from(e.results).map((x) => x[0].transcript).join(" ")
      setDraft(heard)
    }
    r.onerror = (e) => {
      if (e.error === "not-allowed") toast.error("Allow the microphone to talk to Tozy.")
    }
    r.onend = () => {
      setListening(false)
      rec.current = null
      if (heard.trim()) void ask(heard, true)
    }
    rec.current = r
    setListening(true)
    r.start()
  }

  const setCard = (turnId: number, cardId: string, state: CardState) =>
    setTurns((all) => all.map((t) => (t.id === turnId ? { ...t, proposals: t.proposals?.map((p) => (p.id === cardId ? { ...p, state } : p)) } : t)))

  const confirm = async (turnId: number, p: Proposal) => {
    setCard(turnId, p.id, "running")
    const res = await runProposal(p.action).catch(() => ({ ok: false as const, error: "Could not save. Try again." }))
    if (!res.ok) {
      setCard(turnId, p.id, "open")
      toast.error(res.error)
      return
    }
    setCard(turnId, p.id, "done")
    toast.success(`${p.title}: done`)
    router.refresh()
  }

  const quiet = () => { speaker.stop(); rec.current?.abort() }
  useEffect(() => () => rec.current?.abort(), [])

  // Jarvis-style keys while Tozy is on screen: M to talk, S to stop the voice. Not while typing.
  const keys = useRef({ listen, stop: speaker.stop })
  useEffect(() => { keys.current = { listen, stop: speaker.stop } })
  useEffect(() => {
    if (!active || !enabled) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, [contenteditable=true]")) return
      if (e.key === "m" || e.key === "M") { e.preventDefault(); keys.current.listen() }
      if (e.key === "s" || e.key === "S") { e.preventDefault(); keys.current.stop() }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, enabled])

  return { turns, people, draft, setDraft, busy, lang, setLang, voiceOn, setVoiceOn, listening, speaker, canListen, ask, listen, setCard, confirm, quiet }
}

type TozyState = ReturnType<typeof useTozy>
const CHIP = "border-foreground/15 text-foreground/70 hover:text-foreground inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur"
const KBD = "border-foreground/20 bg-foreground/10 inline-flex h-5 items-center rounded border px-1.5 font-mono text-xs"

/**
 * The Tozy screen, reusing the Jarvis design system as it is (light = Jarvis "Clean", dark = Jarvis "Hologram"; see `.tozy` in
 * globals.css). The same screen for chat and voice, in the side panel or full page (`full`: bigger type, centred like Jarvis).
 */
function TozyScreen({ t, enabled, shopName, full, title, description, actions }: { t: TozyState; enabled: boolean; shopName: string; full?: boolean; title: React.ReactNode; description: React.ReactNode; actions: React.ReactNode }) {
  const { turns, people, draft, setDraft, busy, lang, setLang, voiceOn, setVoiceOn, listening, speaker, canListen, ask, listen, setCard, confirm } = t
  const state = listening ? "listening" : busy ? "busy" : speaker.speaking ? "speaking" : "idle"
  const status = { listening: "Listening · speak now, or press M when done", busy: "", speaking: "Speaking · press S or Stop voice to cut in", idle: "" }[state]
  const column = full ? "mx-auto w-full max-w-3xl" : ""

  return (
    <>
      <div className="tozy-aura" aria-hidden>
        <i /><i /><i /><i /><i /><i /><i />
      </div>

      <header className={cn("flex items-start gap-2 pt-4", full ? "px-6" : "px-4")}>
        <div className="min-w-0 flex-1">
          {title}
          {description}
        </div>
        {enabled ? (
          <button type="button" className={CHIP} aria-pressed={voiceOn} onClick={() => { if (voiceOn) speaker.stop(); setVoiceOn(!voiceOn) }}>
            {voiceOn ? "Voice on" : "Voice off"}
          </button>
        ) : null}
        {actions}
      </header>

      {/* Jarvis's status pill. */}
      <div className="flex min-h-9 items-center justify-center px-4 pt-2" role="status">
        {status ? <p className="rounded-full border border-cyan-400/50 bg-cyan-400/10 px-4 py-1 text-center text-sm text-cyan-700 backdrop-blur dark:text-cyan-200">{status}</p> : null}
      </div>

      {!enabled ? (
        <div className={cn("flex flex-1 flex-col justify-center gap-4 px-6", column)}>
          <p className="text-2xl font-semibold tracking-tight">Tozy, your buddy, comes with Pro</p>
          <p className="text-foreground/60 text-sm leading-relaxed">Ask Tozy about today&apos;s sales, low stock, waiting orders or your best customers, by typing or speaking in English, Tamil or Hindi. It can also change order status, stock, prices and coupons after you confirm.</p>
          <Link href="/settings/plan" className="bg-foreground text-background w-fit rounded-lg px-4 py-2 text-sm font-medium shadow-lg transition-opacity hover:opacity-90">See the Pro plan</Link>
        </div>
      ) : (
        <>
          <MessageScrollerProvider autoScroll>
            <MessageScroller className="min-h-0 flex-1">
              <MessageScrollerViewport className={full ? "px-6 py-4" : "px-5 py-2"}>
                <MessageScrollerContent className={cn("gap-5", column, full && "gap-7")}>
                  {turns.length === 0 ? (
                    <div className={cn("flex flex-col gap-5", full ? "pt-[12vh]" : "pt-8")}>
                      <p className={cn("leading-snug font-light", full ? "text-4xl sm:text-5xl" : "text-3xl")}>
                        {greeting(lang)}, <span className="rounded bg-cyan-400/20 px-0.5">{shopName}.</span>
                      </p>
                      <p className={cn("text-foreground/50 leading-relaxed font-light", full ? "text-lg" : "text-base")}>I&apos;m Tozy. Ask about your sales, orders, stock or customers. Press Speak and talk, or type below.</p>
                      <ul className="flex flex-wrap gap-2">
                        {SUGGESTIONS[lang].map((q) => (
                          <li key={q}>
                            <button type="button" className="border-foreground/15 text-foreground/80 hover:bg-foreground/5 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors" onClick={() => ask(q, false)}>{q}</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {turns.map((turn) => (
                    <MessageScrollerItem key={turn.id} messageId={String(turn.id)} scrollAnchor={turn.role === "user"} className="animate-in duration-300 fade-in slide-in-from-bottom-1">
                      {turn.role === "user" ? (
                        <p className={cn("text-foreground/50 leading-relaxed font-light", full ? "text-lg sm:text-xl" : "text-base")}>{turn.text}</p>
                      ) : (
                        <div className="flex flex-col gap-3">
                          <SpokenAnswer text={turn.text} people={people} live={speaker.speakingId === turn.id} progress={speaker.progress} failed={turn.failed} full={full} />
                          {!turn.failed ? (
                            <button type="button" className={cn(CHIP, "w-fit")} onClick={() => (speaker.speakingId === turn.id ? speaker.stop() : speaker.say(turn.id, turn.text.replace(TAG, SOMEONE[lang]), lang))}>
                              {speaker.speakingId === turn.id ? "Stop voice" : "Read aloud"}
                            </button>
                          ) : null}
                          {turn.proposals?.map((p) => (
                            // Jarvis's draft-task panel: "Draft task · not created yet", then Create task / Cancel.
                            <section key={p.id} className="tozy-card w-full rounded-xl border border-cyan-400/50 bg-cyan-50/60 p-4 text-left shadow-[0_0_30px_rgba(34,211,238,0.18)] backdrop-blur sm:p-5 dark:bg-cyan-950/30" data-testid="assistant-card">
                              <header className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-medium tracking-widest text-cyan-700 uppercase dark:text-cyan-300">{CARD_LABEL[p.action.kind]} · {p.state === "done" ? "done" : "not changed yet"}</p>
                                {p.destructive ? <span className="rounded-full border border-red-500/50 bg-red-500/10 px-2.5 py-0.5 text-xs font-medium text-red-600 dark:text-red-300">Cancels</span> : null}
                              </header>
                              <h2 className="mt-2 text-lg leading-snug font-semibold">{p.title}</h2>
                              <p className="text-foreground/70 mt-1 text-sm leading-relaxed">{p.detail}</p>
                              {p.state === "done" ? null : p.state === "dismissed" ? (
                                <p className="text-foreground/50 mt-3 text-xs">Left as it is.</p>
                              ) : (
                                <div className="mt-4 flex flex-wrap items-center gap-3">
                                  <button type="button" disabled={p.state === "running"} onClick={() => confirm(turn.id, p)} className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-semibold text-slate-950 shadow transition-opacity hover:opacity-90 disabled:opacity-50">
                                    {p.state === "running" ? "Saving…" : "Confirm"}
                                  </button>
                                  <button type="button" disabled={p.state === "running"} onClick={() => setCard(turn.id, p.id, "dismissed")} className="border-foreground/20 rounded-lg border px-4 py-2 text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-50">
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </section>
                          ))}
                        </div>
                      )}
                    </MessageScrollerItem>
                  ))}
                  {busy ? (
                    <MessageScrollerItem messageId="busy">
                      <ShimmeringText text="Thinking..." className="text-2xl font-light tracking-wide whitespace-nowrap" />
                    </MessageScrollerItem>
                  ) : null}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>

          <div className={cn("flex flex-col gap-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]", full ? "px-6 md:pb-8" : "px-4")}>
            {/* Jarvis's bottom controls. */}
            <div className="flex items-center justify-center gap-2">
              {canListen ? (
                <button type="button" disabled={busy} onClick={listen} aria-pressed={listening} className={cn("inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium whitespace-nowrap shadow-lg transition-opacity hover:opacity-90 disabled:opacity-50", listening ? "bg-background text-foreground border-foreground/15" : "border-cyan-400/60 bg-cyan-400 text-slate-950")}>
                  <HugeiconsIcon icon={listening ? StopIcon : Mic01Icon} strokeWidth={2} className="size-4" />
                  {listening ? "Done" : "Speak"}
                  <kbd className={KBD}>M</kbd>
                </button>
              ) : null}
              {speaker.speaking ? (
                <button type="button" onClick={speaker.stop} className="bg-foreground text-background border-foreground/10 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium shadow-lg transition-opacity hover:opacity-90">
                  Stop voice
                  <kbd className="border-background/20 bg-background/10 inline-flex h-5 items-center rounded border px-1.5 font-mono text-xs">S</kbd>
                </button>
              ) : null}
            </div>
            <div className="flex justify-center gap-1.5">
              {LANGS.map((l) => (
                <button key={l.key} type="button" aria-pressed={lang === l.key} onClick={() => setLang(l.key)} className={cn("rounded-full border px-3 py-1 text-xs transition-colors", lang === l.key ? "border-cyan-400/60 bg-cyan-400/10 text-cyan-700 dark:text-cyan-200" : "border-foreground/15 text-foreground/70 hover:text-foreground")}>
                  {l.label}
                </button>
              ))}
            </div>
            <form className={cn("flex gap-2", column)} onSubmit={(e) => { e.preventDefault(); void ask(draft, false) }}>
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={listening ? "Listening…" : "Or type to Tozy"} aria-label="Ask Tozy" disabled={busy} maxLength={1000} className="border-input bg-background text-foreground focus-visible:ring-ring/50 h-9 min-w-0 flex-1 rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]" />
              <button type="submit" aria-label="Send" disabled={!draft.trim() || busy} className="bg-foreground text-background inline-flex size-9 shrink-0 items-center justify-center rounded-md transition-opacity hover:opacity-90 disabled:opacity-40">
                <HugeiconsIcon icon={SendHorizontalIcon} strokeWidth={2} className="size-4" />
              </button>
            </form>
          </div>
        </>
      )}
    </>
  )
}

const LABEL = "text-foreground/50 font-mono text-[10px] leading-tight font-normal tracking-widest uppercase dark:text-cyan-300/70"
const SUBLABEL = "text-foreground/50 mt-0.5 truncate font-mono text-[10px] tracking-widest uppercase dark:text-cyan-300/50"

/**
 * Tozy (feature name TanyTozy), the shop's AI buddy (Pro plan), in a side panel from the top bar. "Full screen" opens the Tozy page.
 * Customer names are filled in on this screen only; the AI sees codes. Below Pro it explains the plan.
 */
export function BusinessAssistant({ enabled, shopName }: { enabled: boolean; shopName: string }) {
  const [open, setOpen] = useState(false)
  const t = useTozy(enabled, open)
  return (
    <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (!o) t.quiet() }}>
      {/* In the top bar: an outlined text button ("Ask AI" on Cloudflare) with a red light running round its edge (`ai-stroke`); just the plain icon on a phone. */}
      <SheetTrigger
        aria-label="Ask Tozy, your buddy"
        title="Tozy"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ai-stroke relative gap-1.5 px-3 text-[13px] font-medium [&_svg]:size-[17px] max-md:size-9 max-md:border-transparent max-md:bg-transparent max-md:px-0 max-md:[&_svg]:size-5")}
        data-testid="assistant-open"
      >
        <HugeiconsIcon icon={AiMagicIcon} strokeWidth={2} />
        <span className="max-md:hidden">Ask Tozy</span>
      </SheetTrigger>
      <SheetContent side="right" showCloseButton={false} className="tozy flex flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <TozyScreen
          t={t}
          enabled={enabled}
          shopName={shopName}
          title={<SheetTitle className={LABEL}>Tozy · your buddy</SheetTitle>}
          description={<SheetDescription className={SUBLABEL}>{shopName}</SheetDescription>}
          actions={
            <>
              <SheetClose render={<Link href="/tozy" />} className={CHIP} aria-label="Open Tozy full screen">
                <HugeiconsIcon icon={ArrowExpand01Icon} strokeWidth={2} className="size-3.5" />
                Full screen
              </SheetClose>
              <SheetClose className={cn(CHIP, "px-2")} aria-label="Close">
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
              </SheetClose>
            </>
          }
        />
      </SheetContent>
    </Sheet>
  )
}

/** The Tozy page: the same screen as the panel, filling the backend beside the menu, like the Jarvis screen. */
export function TozyPage({ enabled, shopName }: { enabled: boolean; shopName: string }) {
  const t = useTozy(enabled, true)
  return (
    <div className="tozy tozy-page relative flex flex-col overflow-hidden">
      <TozyScreen
        t={t}
        enabled={enabled}
        shopName={shopName}
        full
        title={<h1 className={LABEL}>Tozy · your buddy</h1>}
        description={<p className={SUBLABEL}>{shopName}</p>}
        actions={null}
      />
    </div>
  )
}

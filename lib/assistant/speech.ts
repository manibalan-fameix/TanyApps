/**
 * The assistant's voice: Gemini text-to-speech, streamed as raw 16-bit mono PCM at 24 kHz, the same way the team's Jarvis speaks
 * (workers/jarvis/tts.mjs). Audio starts within about a second; the browser plays it as it arrives.
 */

export const SAMPLE_RATE = 24_000
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]
const VOICE = "Kore"
const STYLE = "warm, clear and friendly, like a helpful shop manager giving a quick update, at a natural pace and full volume"
let working: string | null = null

/** Brand and symbols said the right way. "Tany" is said தனி ("Thani"). */
export function forSpeech(text: string, lang: string): string {
  const t = text
    .replace(/₹\s?([\d,]+)/g, lang === "ta" ? "$1 ரூபாய்" : "$1 rupees")
    .replace(/^\s*-\s*/gm, "")
    .replace(/[*_`#>]/g, "")
    .replace(/\s*\n+\s*/g, ". ")
  // TanyTozy is said "Thani Toe-zee"; in Tamil script டோஸி.
  if (lang === "ta") return t.replace(/\bTanyTozy\b/g, "தனி டோஸி").replace(/\bTozy\b/g, "டோஸி").replace(/\bTany\b/g, "தனி")
  return t.replace(/\bTanyTozy\b/g, "Thani Tozy").replace(/\bTany\b/g, "Thani")
}

function target(key: string, model: string): { url: string; headers: Record<string, string> } {
  const path = `${encodeURIComponent(model)}:streamGenerateContent`
  if (key.startsWith("AQ.")) return { url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${path}?alt=sse&key=${encodeURIComponent(key)}`, headers: { "content-type": "application/json" } }
  return { url: `https://generativelanguage.googleapis.com/v1beta/models/${path}?alt=sse`, headers: { "content-type": "application/json", "x-goog-api-key": key } }
}

function body(text: string, model: string) {
  // Newer models take the delivery style in its own field; older ones read an instruction in the text.
  const part = /3\.8/.test(model) ? { text, speechMetadata: { style: STYLE } } : { text: `Say in a ${STYLE} voice: ${text}` }
  return JSON.stringify({
    contents: [{ role: "user", parts: [part] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
  })
}

function pcm(res: Response): ReadableStream<Uint8Array> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  return new ReadableStream({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return controller.close()
        buffer += value
        const lines = buffer.split("\n")
        buffer = lines.pop() ?? ""
        let sent = false
        for (const line of lines) {
          if (!line.startsWith("data:")) continue
          let data: string | undefined
          try {
            const parts = (JSON.parse(line.slice(5)) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] }).candidates?.[0]?.content?.parts ?? []
            data = parts.find((p) => p.inlineData?.data)?.inlineData?.data
          } catch {
            continue
          }
          if (!data) continue
          const bin = atob(data)
          const bytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
          controller.enqueue(bytes)
          sent = true
        }
        if (sent) return
      }
    },
    cancel() {
      reader.cancel().catch(() => {})
    },
  })
}

/** Raw PCM for the text. Throws when no model answers, so the page can fall back to the phone's own voice. */
export async function speak(text: string, lang: string, key: string): Promise<ReadableStream<Uint8Array>> {
  const said = forSpeech(text, lang).slice(0, 700)
  let last: unknown = new Error("tts failed")
  for (const model of [...new Set([working, ...MODELS].filter((m): m is string => Boolean(m)))]) {
    const { url, headers } = target(key, model)
    const res = await fetch(url, { method: "POST", headers, body: body(said, model), signal: AbortSignal.timeout(30_000) })
    if (res.ok && res.body) {
      working = model
      return pcm(res)
    }
    last = new Error(`tts ${res.status}`)
    // A model name this key does not know: try the next one. Anything else will not change with another name.
    if (res.status !== 404 && res.status !== 400) break
  }
  throw last
}

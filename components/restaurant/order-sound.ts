/** What plays when a new order arrives while Tany is open. Chosen on each device, in Notifications. */
export const ORDER_SOUNDS = [
  { value: "voice-1", label: "Voice 1 (short)", file: "/sounds/new-order-voice-1.mp3" },
  { value: "voice-2", label: "Voice 2 (long)", file: "/sounds/new-order-voice-2.mp3" },
  { value: "chime", label: "Chime, no voice", file: null },
] as const
export type OrderSound = (typeof ORDER_SOUNDS)[number]["value"]
export const DEFAULT_ORDER_SOUND: OrderSound = "voice-1"

const KEY = "tany-order-sound"

/** An unknown or missing choice is the default. */
export const asOrderSound = (value: unknown): OrderSound => ORDER_SOUNDS.find((s) => s.value === value)?.value ?? DEFAULT_ORDER_SOUND

export function savedOrderSound(): OrderSound {
  try {
    return asOrderSound(localStorage.getItem(KEY))
  } catch {
    return DEFAULT_ORDER_SOUND
  }
}

export function saveOrderSound(sound: OrderSound) {
  try {
    localStorage.setItem(KEY, sound)
  } catch {
    // Not saved; applies for this session.
  }
}

/** A short two-note chime. Browsers only allow sound after the person has tapped something. */
export function chime(ctx: AudioContext) {
  const now = ctx.currentTime
  ;[880, 1175].forEach((freq, i) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, now + i * 0.18)
    gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.18 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.3)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now + i * 0.18)
    osc.stop(now + i * 0.18 + 0.32)
  })
}

const loaded = new Map<string, Promise<AudioBuffer>>()
let playing: AudioBufferSourceNode | null = null
let latest = 0

/** Plays the chosen sound, stopping one still playing. The chime stands in when the recording cannot be loaded, so an order is never silent. */
export async function playOrderSound(ctx: AudioContext, sound: OrderSound) {
  const mine = ++latest
  playing?.stop()
  playing = null
  const file = ORDER_SOUNDS.find((s) => s.value === sound)?.file
  if (!file) return chime(ctx)
  try {
    let buffer = loaded.get(file)
    if (!buffer) {
      buffer = fetch(file).then(async (res) => {
        if (!res.ok) throw new Error(`Sound ${res.status}`)
        return ctx.decodeAudioData(await res.arrayBuffer())
      })
      loaded.set(file, buffer)
    }
    const source = ctx.createBufferSource()
    source.buffer = await buffer
    if (mine !== latest) return
    source.connect(ctx.destination)
    source.start()
    playing = source
  } catch {
    loaded.delete(file)
    if (mine === latest) chime(ctx)
  }
}

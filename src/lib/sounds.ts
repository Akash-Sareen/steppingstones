// The app's two sounds, made in code so there is nothing to download. A reminder is three stones being
// stacked; a nudge is a quick double tap and a rising note. A web app cannot choose the sound of a system
// notification, so these play only while the app is open and in view.
export type SoundKind = 'reminder' | 'nudge'

const KEY = 'ss-sounds'
export const soundsOn = () => { try { return localStorage.getItem(KEY) !== 'off' } catch { return true } }
export const setSoundsOn = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* storage blocked */ } }

/** One stone landing: a short click, then a woody note that dies away. */
function stone(ctx: BaseAudioContext, out: AudioNode, at: number, hz: number, ring: number, loud: number, slideTo = hz) {
  for (const [ratio, level, life] of [[1, 1, ring], [2.76, 0.32, ring * 0.35], [5.4, 0.12, ring * 0.16]]) {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.setValueAtTime(hz * ratio, at)
    if (slideTo !== hz) o.frequency.exponentialRampToValueAtTime(slideTo * ratio, at + 0.09)
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(loud * level, at + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, at + life)
    o.connect(g).connect(out)
    o.start(at)
    o.stop(at + life + 0.02)
  }
  const n = Math.floor(ctx.sampleRate * 0.02), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 2400; g.gain.value = loud * 0.7
  s.connect(f).connect(g).connect(out)
  s.start(at)
}

/** Puts a sound on any audio context, and returns how long it lasts in seconds. */
export function schedule(ctx: BaseAudioContext, kind: SoundKind, at = ctx.currentTime): number {
  const out = ctx.createGain()
  out.gain.value = 0.5
  out.connect(ctx.destination)
  if (kind === 'reminder') {
    stone(ctx, out, at, 523, 0.2, 0.7)
    stone(ctx, out, at + 0.15, 659, 0.22, 0.75)
    stone(ctx, out, at + 0.32, 1047, 0.75, 0.8)
    return 1.15
  }
  stone(ctx, out, at, 659, 0.1, 0.75)
  stone(ctx, out, at + 0.1, 659, 0.1, 0.8)
  stone(ctx, out, at + 0.26, 784, 0.5, 0.8, 1175)
  return 0.85
}

let ctx: AudioContext | null = null

/** Browsers allow sound only after a tap, so get ready on the first one. */
export function readySounds() {
  const go = () => { try { ctx ??= new AudioContext(); void ctx.resume() } catch { /* no audio here */ } }
  addEventListener('pointerdown', go, { once: true })
}

/** Returns whether it could play. */
export function playSound(kind: SoundKind): boolean {
  if (!ctx || ctx.state !== 'running') return false
  schedule(ctx, kind)
  return true
}

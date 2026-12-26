// Motor de áudio (Web Audio API). Tudo local no navegador.

let ctx: AudioContext | null = null
let master: GainNode | null = null

export function audioContext(): AudioContext {
  if (!ctx) {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = 0.9
    master.connect(ctx.destination)
  }
  return ctx
}

export async function resumeAudio() {
  const c = audioContext()
  if (c.state === 'suspended') await c.resume()
  return c
}

export function midiToFreqClient(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

/** Palheta sintética: harmónicos com decaimento rápido, som próximo de corda dedilhada. */
export function pluck(midi: number, when = 0, duration = 1.6, gain = 0.22) {
  const c = audioContext()
  const freq = midiToFreqClient(midi)
  const t0 = c.currentTime + when
  const out = c.createGain()
  out.gain.setValueAtTime(0.0001, t0)
  out.gain.exponentialRampToValueAtTime(gain, t0 + 0.008)
  out.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  out.connect(master ?? c.destination)

  const filter = c.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(Math.min(freq * 9, 9000), t0)
  filter.frequency.exponentialRampToValueAtTime(Math.max(freq * 2, 400), t0 + duration * 0.8)
  filter.Q.value = 0.7
  filter.connect(out)

  const partials: [number, number, OscillatorType][] = [
    [1, 0.6, 'triangle'],
    [2, 0.22, 'sine'],
    [3, 0.11, 'sine'],
    [4.01, 0.05, 'sine'],
  ]
  for (const [mult, level, type] of partials) {
    const osc = c.createOscillator()
    osc.type = type
    osc.frequency.value = freq * mult
    const g = c.createGain()
    g.gain.value = level
    osc.connect(g)
    g.connect(filter)
    osc.start(t0)
    osc.stop(t0 + duration + 0.05)
  }
}

export function playMidiSequence(midis: number[], opts: { bpm?: number; subdivision?: number; strum?: number; onNote?: (i: number) => void } = {}) {
  const bpm = opts.bpm ?? 90
  const step = (60 / bpm) / (opts.subdivision ?? 1)
  midis.forEach((midi, i) => {
    pluck(midi, i * step, Math.max(0.9, step * 2.5))
    opts.onNote?.(i)
  })
  return midis.length * step
}

export function strumChord(midis: number[], spread = 0.035, duration = 1.8) {
  midis.forEach((midi, i) => pluck(midi, i * spread, duration))
}

/** Metrónomo com agendamento preciso (lookahead) e callback de compasso. */
export class Metronome {
  private timer: number | null = null
  private nextNoteTime = 0
  private beat = 0
  bpm = 90
  beats = 4
  subdivision = 1
  accent = true
  onBeat: ((beat: number, isAccent: boolean) => void) | null = null

  start() {
    const c = audioContext()
    this.nextNoteTime = c.currentTime + 0.08
    this.beat = 0
    const tick = () => {
      const lookahead = 0.12
      while (this.nextNoteTime < audioContext().currentTime + lookahead) {
        this.scheduleClick(this.nextNoteTime, this.beat % this.beats === 0)
        const interval = (60 / this.bpm) / this.subdivision
        this.nextNoteTime += interval
        this.beat = (this.beat + 1) % (this.beats * this.subdivision)
      }
    }
    tick()
    this.timer = window.setInterval(tick, 25)
  }

  private scheduleClick(time: number, isAccent: boolean) {
    const c = audioContext()
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = 'square'
    const subBeat = this.beat % this.subdivision
    const mainBeat = Math.floor(this.beat / this.subdivision)
    const freq = subBeat !== 0 ? 900 : (this.accent && isAccent ? 1600 : 1150)
    osc.frequency.value = freq
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(subBeat !== 0 ? 0.06 : (isAccent ? 0.2 : 0.13), time + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.055)
    osc.connect(g)
    g.connect(master ?? c.destination)
    osc.start(time)
    osc.stop(time + 0.07)
    if (subBeat === 0) {
      const delay = Math.max(0, (time - c.currentTime) * 1000)
      setTimeout(() => this.onBeat?.(mainBeat, isAccent), delay)
    }
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.beat = 0
  }

  get running() {
    return this.timer !== null
  }
}

/** Detecção de altura por autocorrelação normalizada (prioridade: nota + afinação). */
export function detectPitch(buffer: Float32Array, sampleRate: number): { freq: number; clarity: number } {
  const size = buffer.length
  let rms = 0
  for (let i = 0; i < size; i++) rms += buffer[i] * buffer[i]
  rms = Math.sqrt(rms / size)
  if (rms < 0.008) return { freq: -1, clarity: 0 }

  const c = new Float32Array(size).fill(0)
  for (let lag = 0; lag < size; lag++) {
    let sum = 0
    for (let i = 0; i < size - lag; i++) sum += buffer[i] * buffer[i + lag]
    c[lag] = sum
  }

  let d = 0
  while (d < size - 1 && c[d] > c[d + 1]) d++
  let maxVal = -1
  let maxPos = -1
  for (let i = d; i < size; i++) {
    if (c[i] > maxVal) { maxVal = c[i]; maxPos = i }
  }
  if (maxPos <= 0) return { freq: -1, clarity: 0 }

  // refinamento parabólico
  const x1 = c[maxPos - 1] ?? c[maxPos]
  const x2 = c[maxPos]
  const x3 = c[maxPos + 1] ?? c[maxPos]
  const a = (x1 + x3 - 2 * x2) / 2
  const b = (x3 - x1) / 2
  const truePos = a ? maxPos - b / (2 * a) : maxPos
  const freq = sampleRate / truePos
  if (freq < 55 || freq > 1400) return { freq: -1, clarity: 0 }
  const clarity = maxVal / (c[0] || 1)
  return { freq, clarity: Math.min(1, clarity * 3) }
}

export function freqToMidi(freq: number) {
  return 69 + 12 * Math.log2(freq / 440)
}

export function centsOff(freq: number, targetFreq: number) {
  return 1200 * Math.log2(freq / targetFreq)
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function midiToName(midi: number) {
  const rounded = Math.round(midi)
  return `${NOTE_NAMES[((rounded % 12) + 12) % 12]}${Math.floor(rounded / 12) - 1}`
}

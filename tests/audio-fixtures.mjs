// Gerador de áudio sintético para testar o motor de análise.
//
// IMPORTANTE: este áudio é gerado por código, não é música de ninguém. Serve
// para medir o motor com verdade conhecida (acordes, andamento, compasso). Não
// substitui uma avaliação com gravações reais — essa está descrita em
// docs/FASE-5-ANALISE-AUDIO.md, incluindo o que não foi possível fazer aqui.

export const NOTE_INDEX = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }

const CHORD_INTERVALS = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dom7: [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dim: [0, 3, 6],
  sus4: [0, 5, 7],
}

/** 'Am' → {root:9, quality:'min'}; 'G7' → {root:7, quality:'dom7'}. */
export function parseChord(name) {
  const m = /^([A-G]#?)(.*)$/.exec(name)
  if (!m) throw new Error(`acorde inválido: ${name}`)
  const root = NOTE_INDEX[m[1]]
  const suffix = m[2]
  const quality = suffix === '' ? 'maj'
    : suffix === 'm' ? 'min'
      : suffix === '7' ? 'dom7'
        : suffix === 'maj7' ? 'maj7'
          : suffix === 'm7' ? 'min7'
            : suffix === 'dim' ? 'dim'
              : suffix === 'sus4' ? 'sus4'
                : null
  if (!quality) throw new Error(`qualidade não suportada: ${suffix}`)
  return { root, quality }
}

function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12)
}

/**
 * Sintetiza uma progressão "tocada": cada acorde é um acorde de guitarra
 * arpejado/rasgado com harmónicos, mais bombo e caixa sintéticos.
 */
export function renderProgression({
  progression, bpm, meter = 4, sampleRate = 22050, barsPerChord = 1, seed = 7,
  noiseLevel = 0.02, timbre = 'guitar', withDrums = true, tempoChange = null,
}) {
  let rngState = seed
  const rnd = () => {
    rngState = (rngState * 1664525 + 1013904223) % 4294967296
    return rngState / 4294967296
  }

  const beatSec = 60 / bpm
  const beatsPerChord = meter * barsPerChord
  const totalBeats = beatsPerChord * progression.length
  const duration = totalBeats * beatSec
  const length = Math.ceil(duration * sampleRate)
  const out = new Float32Array(length)

  const chords = progression.map((name, i) => ({
    chord: name,
    start: i * beatsPerChord * beatSec,
    end: (i + 1) * beatsPerChord * beatSec,
  }))

  for (const [i, name] of progression.entries()) {
    const { root, quality } = parseChord(name)
    const startSec = i * beatsPerChord * beatSec
    const endSec = startSec + beatsPerChord * beatSec
    const intervals = CHORD_INTERVALS[quality]
    // como numa guitarra: a fundamental fica na voz mais grave (E2..D#3) e as
    // restantes vozes acima dela, sem inversões
    let rootMidi = 36 + root
    while (rootMidi < 40) rootMidi += 12
    const voiced = [rootMidi]
    for (const iv of intervals.filter((i) => i !== 0)) {
      let midi = rootMidi + (iv % 12)
      if (midi <= rootMidi) midi += 12
      voiced.push(midi)
    }
    voiced.sort((a, b) => a - b)
    const midis = voiced

    for (let beat = 0; beat < beatsPerChord; beat += 1) {
      const strumAt = startSec + beat * beatSec
      // rasgar em colcheias, com acento no tempo (padrão de acompanhamento)
      const hits = [0, 0.5]
      const accent = beat % meter === 0 ? 1.25 : beat % 2 === 0 ? 1.0 : 0.8
      for (const h of hits) {
        const onset = strumAt + h * beatSec
        void accent
        voiced.forEach((midi, si) => {
          const noteStart = onset + si * 0.008 // pequeno desfasamento de rasgado
          const startIdx = Math.floor(noteStart * sampleRate)
          if (startIdx >= length) return
          const dur = Math.min(beatSec * 1.2, duration - noteStart)
          const noteLength = Math.floor(dur * sampleRate)
          const freq = midiToHz(midi)
          const amp = 0.16 / (1 + si * 0.25)
          for (let k = 0; k < noteLength; k += 1) {
            const t = k / sampleRate
            const env = Math.exp(-t * 3.2) * (1 - Math.exp(-t * 260))
            let v = 0
            if (timbre === 'guitar') {
              v = Math.sin(2 * Math.PI * freq * t) * 1.0
                + Math.sin(2 * Math.PI * freq * 2 * t) * 0.45
                + Math.sin(2 * Math.PI * freq * 3 * t) * 0.28
                + Math.sin(2 * Math.PI * freq * 4 * t) * 0.14
                + Math.sin(2 * Math.PI * freq * 5 * t) * 0.08
            } else if (timbre === 'organ') {
              v = Math.sin(2 * Math.PI * freq * t) * 0.8
                + Math.sin(2 * Math.PI * freq * 2 * t) * 0.5
                + Math.sin(2 * Math.PI * freq * 4 * t) * 0.3
            } else {
              v = Math.sin(2 * Math.PI * freq * t)
            }
            const idx = startIdx + k
            if (idx < length) out[idx] += v * env * amp
          }
        })
      }
    }
    void midis
    void endSec
  }

  if (withDrums) {
    const beats = Math.floor(totalBeats)
    for (let b = 0; b < beats; b += 1) {
      const at = b * beatSec
      const beatInBar = b % meter
      if (beatInBar === 0 || (meter === 4 && beatInBar === 2)) addKick(out, at, sampleRate, 0.22)
      if (beatInBar === 1 || beatInBar === 3) addSnare(out, at, sampleRate, 0.12, rnd)
    }
  }

  // ruído de fundo e nivelamento
  let peak = 0
  for (let i = 0; i < length; i += 1) {
    out[i] += (rnd() * 2 - 1) * noiseLevel
    peak = Math.max(peak, Math.abs(out[i]))
  }
  if (peak > 0) for (let i = 0; i < length; i += 1) out[i] = (out[i] / peak) * 0.8

  return {
    samples: out,
    sampleRate,
    durationSec: duration,
    truth: {
      bpm,
      meter,
      chords,
      progression,
      key: null,
      barsPerChord,
      tempoChange,
      synthetic: true,
    },
  }
}

function addKick(out, at, sampleRate, amp) {
  const start = Math.floor(at * sampleRate)
  const len = Math.floor(0.15 * sampleRate)
  for (let k = 0; k < len; k += 1) {
    const t = k / sampleRate
    const env = Math.exp(-t * 26)
    const freq = 110 * Math.exp(-t * 18) + 45
    const idx = start + k
    if (idx < out.length) out[idx] += Math.sin(2 * Math.PI * freq * t) * env * amp
  }
}

function addSnare(out, at, sampleRate, amp, rnd) {
  const start = Math.floor(at * sampleRate)
  const len = Math.floor(0.12 * sampleRate)
  for (let k = 0; k < len; k += 1) {
    const t = k / sampleRate
    const env = Math.exp(-t * 38)
    const idx = start + k
    if (idx < out.length) out[idx] += ((rnd() * 2 - 1) * 0.8 + Math.sin(2 * Math.PI * 190 * t) * 0.4) * env * amp
  }
}

/** Pacote WAV 16-bit mono, para enviar pelo mesmo caminho que um ficheiro real. */
export function toWav(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const writeStr = (offset, str) => { for (let i = 0; i < str.length; i += 1) bytes[offset + i] = str.charCodeAt(i) }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, Math.round(v * 32767), true)
  }
  return bytes
}

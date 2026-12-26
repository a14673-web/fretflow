// Motor de análise de áudio do FretFlow (versão 1).
//
// Recebe amostras mono (do ficheiro que o utilizador escolheu analisar) e
// devolve uma ESTIMATIVA estruturada: tonalidade, acordes com tempos e
// confiança, andamento, batidas, compasso provável, mapa de andamento,
// secções e uma sugestão de ritmo marcada como sugestão.
//
// Princípios:
//  · nada é apresentado como certeza — cada bloco tem `basis` e `confidence`;
//  · as percentagens não são inventadas: quando há um número, é o valor interno
//    do modelo e diz-se que não está calibrado;
//  · não há aqui transcrição de posições de guitarra: o acorde é estimado, a
//    posição tocada não é identificada.

import { chromagram, onsetEnvelope, selectTempo, trackBeats, estimateMeter, tempoMap, NOTE_NAMES } from './dsp.js'
import { scoreFrame, decodeChords, estimateKey, diatonicFit, findSections, refineChordQualities } from './harmony.js'
import { toAnalysisRate } from './wav.js'

export const ENGINE_VERSION = 'fretflow-audio-1'
export const DEFAULT_PARAMS = {
  frameSize: 8192,
  chromaHop: 2048,
  onsetHop: 256,
  minChordSec: 0.4,
  maxDurationSec: 8 * 60,
  targetRate: 22050,
}

export const LIMITS = {
  maxDurationSec: DEFAULT_PARAMS.maxDurationSec,
  maxBytes: 40 * 1024 * 1024,
  minDurationSec: 6,
}

function level(score, high = 0.66, mid = 0.33) {
  if (score >= high) return 'alta'
  if (score >= mid) return 'média'
  return 'baixa'
}

/**
 * @param {{samples:Float32Array, sampleRate:number, channels:number, codec:string, durationSec:number}} audio
 */
export function analyzeAudio(audio, { onProgress = () => {}, params = {} } = {}) {
  const p = { ...DEFAULT_PARAMS, ...params }
  const startedAt = Date.now()
  const report = (stage, progress, detail) => onProgress({ stage, progress, detail })

  const inputDuration = Number.isFinite(audio.durationSec)
    ? audio.durationSec
    : audio.samples.length / (audio.sampleRate || 1)
  report('preparar', 4, `Áudio: ${inputDuration.toFixed(1)} s a ${audio.sampleRate} Hz`)
  const { samples, sampleRate } = toAnalysisRate(audio.samples, audio.sampleRate, p.targetRate)
  const durationSec = samples.length / sampleRate
  const limitations = []

  // Silêncio primeiro: é um erro mais específico do que «curto».
  let peak = 0
  let sumSq = 0
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i]
    peak = Math.max(peak, Math.abs(v))
    sumSq += v * v
  }
  const rms = Math.sqrt(sumSq / Math.max(1, samples.length))
  const dynamicRange = peak > 0 ? rms / peak : 0
  if (peak < 1e-4) {
    throw Object.assign(new Error('O áudio está em silêncio — não há nada para analisar.'), { code: 'silent' })
  }
  if (durationSec < LIMITS.minDurationSec) {
    throw Object.assign(new Error('Áudio demasiado curto para análise (mínimo 6 segundos).'), { code: 'too_short' })
  }
  if (dynamicRange < 0.01) limitations.push('Sinal muito comprimido ou saturado: a estimativa de acordes perde precisão.')

  // ------------------------------------------------------------------ croma
  report('croma', 12, 'A calcular o croma por frame')
  const cg = chromagram(samples, sampleRate, {
    frameSize: p.frameSize,
    hop: p.chromaHop,
    onProgress: (frac) => report('croma', 12 + Math.round(frac * 30), `Croma ${Math.round(frac * 100)}%`),
  })
  if (!cg.chroma.length) throw Object.assign(new Error('Áudio demasiado curto para extrair croma.'), { code: 'too_short' })

  // croma médio ponderado pela energia (evita que o silêncio pese na tonalidade)
  const meanChroma = new Float64Array(12)
  let wsum = 0
  cg.chroma.forEach((frame, i) => {
    const w = cg.energy[i] ?? 0
    for (let k = 0; k < 12; k += 1) meanChroma[k] += frame[k] * w
    wsum += w
  })
  if (wsum > 0) for (let k = 0; k < 12; k += 1) meanChroma[k] /= wsum

  // ------------------------------------------------------------- tonalidade
  report('tonalidade', 44, 'A estimar a tonalidade')
  const initialKey = estimateKey(Array.from(meanChroma))

  // ------------------------------------------------------------ batidas/BPM
  report('ritmo', 50, 'A medir ataques e andamento')
  const env = onsetEnvelope(samples, sampleRate, { hop: p.onsetHop })
  const tempo = selectTempo(env.onset, env.frameRate)
  let beats = { beatFrames: [], beatTimes: [] }
  if (tempo.periodFrames) {
    beats = trackBeats(env.onset, env.frameRate, tempo.periodFrames)
  }
  const rawMeter = estimateMeter(env.onset, beats.beatFrames, env.frameRate, env.lowFlux)
  // Sem acentos claros não se «adivinha» um compasso: assume-se 4/4 e diz-se que
  // é uma assunção, em vez de apresentar 3/4 ou 4/4 como se fosse medido.
  const meter = (rawMeter.confidence ?? 0) < 0.25
    ? {
        ...rawMeter,
        beatsPerBar: 4,
        assumed: true,
        confidence: rawMeter.confidence ?? 0,
        note: 'Compasso assumido como 4/4: os acentos do áudio não permitiram distinguir 4/4 de 3/4.',
        observed: `${rawMeter.beatsPerBar}/4`,
      }
    : rawMeter
  const tmap = tempoMap(beats.beatTimes)

  // ---------------------------------------------------------------- acordes
  report('acordes', 58, 'A estimar acordes e a suavizar mudanças')
  const frames = cg.chroma.map((c, i) => scoreFrame(c, cg.bass[i]))
  const decoded = decodeChords(frames, {
    frameRate: cg.frameRate,
    minDurationSec: p.minChordSec,
    silence: cg.energy,
  })

  report('acordes', 76, 'A validar a coerência harmónica')
  // a sequência de acordes desfaz a confusão clássica entre relativa maior e menor
  const key = refineKeyWithChords(initialKey, decoded.segments)
  // tríades que na verdade têm sétima (só dentro da tonalidade detectada)
  const refinedSegments = refineChordQualities(decoded.segments, frames, key)
  const fit = diatonicFit(refinedSegments, key)

  const chordSegments = refinedSegments.map((s) => {
    const margin = Math.max(0, Math.min(1, s.margin / 0.25))
    const conf = Math.min(0.95, margin * 0.7 + Math.min(1, (s.end - s.start) / 1.5) * 0.3)
    return {
      start: Math.round(s.start * 100) / 100,
      end: Math.round(s.end * 100) / 100,
      chord: s.chord,
      root: s.root ?? null,
      quality: s.quality ?? null,
      notes: s.notes ?? [],
      confidence: level(conf),
      confidenceScore: Math.round(conf * 100) / 100,
      basis: 'estimated-analysis',
    }
  })

  // ---------------------------------------------------------------- secções
  report('secções', 86, 'A procurar mudanças de secção')
  const sections = findSections(cg.chroma, cg.times, beats.beatTimes, { minSectionSec: 8 })

  // -------------------------------------------------------------- sugestões
  const suggestion = strummingSuggestion(env, beats.beatFrames, meter)
  if (sections.length) limitations.push('As etiquetas de secção são agrupamentos por semelhança harmónica, não nomes confirmados.')
  if (key.mode === 'minor' && fit < 0.7) limitations.push('Muitos acordes fora da escala estimada: pode haver modulação ou a tonalidade estar errada.')
  limitations.push('Acordes estimados a partir do espetro: inversões, extensões (9ª, 11ª, 13ª) e afinações alternativas não são distinguidas.')

  const chordConfidence = chordSegments.length
    ? chordSegments.reduce((a, s) => a + s.confidenceScore, 0) / chordSegments.length
    : 0

  report('guardar', 92, 'A preparar o resultado')
  return {
    engine: ENGINE_VERSION,
    params: p,
    audio: {
      durationSec: Math.round(durationSec * 100) / 100,
      sourceSampleRate: audio.sampleRate,
      analysisSampleRate: sampleRate,
      channels: audio.channels,
      codec: audio.codec,
      frames: cg.chroma.length,
      peak: Math.round(peak * 1000) / 1000,
      rms: Math.round(rms * 1000) / 1000,
    },
    key: {
      name: key.key,
      root: key.root,
      mode: key.mode,
      confidence: level(Math.max(0, Math.min(0.95, key.margin / 0.12))),
      confidenceScore: Math.round(Math.max(0, Math.min(0.95, key.margin / 0.12)) * 100) / 100,
      metric: 'correlação de Pearson com os perfis de Krumhansl-Kessler (valor interno, não calibrado)',
      correlation: key.score,
      margin: key.margin,
      alternatives: key.alternatives,
      diatonicFit: Math.round(fit * 100) / 100,
      basis: 'estimated-analysis',
    },
    tempo: {
      bpm: tempo.bpm,
      confidence: level(Math.min(0.95, tempo.confidence ?? 0)),
      confidenceScore: Math.round(Math.min(0.95, tempo.confidence ?? 0) * 100) / 100,
      metric: 'saliência do pico de autocorrelação face à média (valor interno)',
      candidates: tempo.candidates ?? [],
      octaveAmbiguous: Boolean(tempo.ambiguous),
      alternatives: tempo.alternatives ?? [],
      salience: tempo.salience ?? null,
      beats: beats.beatTimes.map((t) => Math.round(t * 1000) / 1000),
      beatCount: beats.beatTimes.length,
      meter: {
        name: `${meter.beatsPerBar}/4`,
        beatsPerBar: meter.beatsPerBar,
        assumed: Boolean(meter.assumed),
        observed: meter.observed ?? null,
        note: meter.note ?? null,
        confidence: level(meter.confidence ?? 0),
        confidenceScore: Math.round(Math.min(0.95, meter.confidence ?? 0) * 100) / 100,
        alternatives: meter.alternatives ?? [],
        basis: 'estimated-analysis',
      },
      changes: tmap.changes,
      segments: tmap.segments,
      basis: 'estimated-analysis',
    },
    chords: chordSegments,
    chordsSummary: {
      count: chordSegments.length,
      distinct: [...new Set(chordSegments.map((c) => c.chord))],
      averageConfidenceScore: Math.round(chordConfidence * 100) / 100,
      confidence: level(chordConfidence),
      changesPerMinute: chordSegments.length
        ? Math.round((chordSegments.length / (Math.max(1, durationSec) / 60)) * 10) / 10
        : 0,
      sequence: chordSegments.map((c) => c.chord),
      basis: 'estimated-analysis',
    },
    sections,
    suggestions: [
      {
        kind: 'strumming',
        label: 'Sugestão de ritmo',
        pattern: suggestion.pattern,
        subdivision: suggestion.subdivision,
        confidence: suggestion.confidence,
        basis: 'suggestion',
        note: 'Padrão derivado dos ataques detectados. Não é o padrão original da gravação — é uma sugestão para praticar.',
      },
    ],
    basis: 'estimated-analysis',
    limitations,
    tookMs: Date.now() - startedAt,
    analyzedAt: new Date().toISOString(),
  }
}

/**
 * Sugestão de braço de ritmo a partir da densidade de ataques nos tempos.
 * Marcada sempre como sugestão: o padrão original não é conhecido.
 */
function strummingSuggestion(env, beatFrames, meter) {
  if (beatFrames.length < 4) return { pattern: [], subdivision: 8, confidence: 'baixa' }
  const subdivision = 8
  const perBar = meter.beatsPerBar * (subdivision / 4)
  const counts = new Array(perBar).fill(0)
  let bars = 0
  for (let b = 0; b + meter.beatsPerBar < beatFrames.length; b += meter.beatsPerBar) {
    bars += 1
    const barStart = beatFrames[b]
    const barEnd = beatFrames[b + meter.beatsPerBar]
    const span = (barEnd - barStart) / perBar
    for (let i = 0; i < perBar; i += 1) {
      const from = Math.round(barStart + i * span)
      const to = Math.round(barStart + (i + 1) * span)
      let peak = 0
      for (let k = from; k < to; k += 1) peak = Math.max(peak, env.onset[k] ?? 0)
      if (peak > 0.45) counts[i] += 1
    }
  }
  const pattern = counts.map((c) => (bars && c / bars >= 0.5 ? 'D' : c / Math.max(1, bars) >= 0.25 ? 'U' : '·'))
  if (!pattern.some((x) => x !== '·')) return { pattern: [], subdivision, confidence: 'baixa' }
  const density = pattern.filter((x) => x !== '·').length / pattern.length
  return { pattern, subdivision, confidence: density > 0.4 && bars > 3 ? 'média' : 'baixa' }
}

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10]

/**
 * Refina a tonalidade combinando o croma com a sequência de acordes:
 *  · quanto tempo de acordes é diatónico a cada tonalidade candidata;
 *  · se o primeiro e o último acorde são a tónica (indício forte em música popular).
 * Sem isto, a relativa maior/menor sai trocada em metade dos casos.
 */
function refineKeyWithChords(initial, segments) {
  const scored = (initial.alternatives.length ? initial.alternatives : [{ key: initial.key, score: initial.score }])
    .map((c) => {
      const [root, mode] = c.key.split(' ')
      const rootIndex = NOTE_NAMES.indexOf(root)
      return { key: c.key, root, rootIndex, mode, correlation: c.score }
    })
  // acrescenta também todas as 24 possibilidades com correlação desconhecida baixa
  for (const rootIndex of Array.from({ length: 12 }, (_, i) => i)) {
    for (const mode of ['major', 'minor']) {
      const key = `${NOTE_NAMES[rootIndex]} ${mode}`
      if (!scored.some((s) => s.key === key)) {
        scored.push({ key, root: NOTE_NAMES[rootIndex], rootIndex, mode, correlation: -1 })
      }
    }
  }
  const musical = segments.filter((s) => s.chord !== 'N')
  const total = musical.reduce((a, s) => a + (s.end - s.start), 0) || 1
  const firstRoot = musical[0]?.root ? NOTE_NAMES.indexOf(musical[0].root) : null
  const lastRoot = musical[musical.length - 1]?.root ? NOTE_NAMES.indexOf(musical[musical.length - 1].root) : null
  const durations = new Map()
  for (const s of musical) durations.set(s.chord, (durations.get(s.chord) ?? 0) + (s.end - s.start))

  let best = null
  for (const cand of scored) {
    const scale = cand.mode === 'minor' ? MINOR_SCALE : MAJOR_SCALE
    let inside = 0
    for (const s of musical) {
      const idx = NOTE_NAMES.indexOf(s.root ?? '')
      if (idx < 0) continue
      if (scale.includes(((idx - cand.rootIndex) % 12 + 12) % 12)) inside += s.end - s.start
    }
    const diatonic = inside / total
    const tonic = Math.max(0, cand.correlation) * 0.9
    const firstBonus = firstRoot === cand.rootIndex ? 0.12 : 0
    const lastBonus = lastRoot === cand.rootIndex ? 0.16 : 0
    // a tónica deve ser um dos acordes usados e com peso
    const tonicShare = (durations.get(cand.root) ?? 0) / total
    const score = tonic + diatonic * 0.6 + firstBonus + lastBonus + Math.min(0.2, tonicShare * 0.5)
    if (!best || score > best.score) best = { ...cand, score, diatonic, tonicShare, firstBonus, lastBonus }
  }
  const sorted = scored
    .map((c) => ({ key: c.key, correlation: c.correlation }))
    .sort((a, b) => (b.correlation ?? 0) - (a.correlation ?? 0))
  return {
    ...initial,
    key: best.key,
    root: best.root,
    rootIndex: best.rootIndex,
    mode: best.mode,
    score: Math.round(best.correlation * 1000) / 1000,
    margin: Math.round((best.score - (sorted[1]?.correlation ?? 0)) * 1000) / 1000,
    alternatives: sorted.slice(0, 5).map((c) => ({ key: c.key, score: c.correlation })),
    diatonicFit: Math.round(best.diatonic * 100) / 100,
    refinedBy: 'chroma+chord-sequence',
  }
}

export { NOTE_NAMES }

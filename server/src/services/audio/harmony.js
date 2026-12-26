// Harmonia: estimativa de acordes, tonalidade e secções.
//
// Modelo simples e explícito:
//  1. cada acorde é um conjunto de classes de altura com pesos (tríade, sétima,
//     quinta diminuta, quarta suspensa);
//  2. a pontuação de cada frame é a semelhança de cosseno entre o croma e o
//     modelo, com bónus quando a fundamental aparece nos graves;
//  3. um HMM/Viterbi com forte preferência por continuar no mesmo acorde e por
//     relações harmónicas próximas evita as mudanças excessivas;
//  4. segmentos demasiado curtos são absorvidos pelo vizinho — uma mudança de
//     acorde a cada 100 ms não existe em música tocada por pessoas.
// Nada disto é transcrição: é estimativa, e o resultado di-lo.

import { NOTE_NAMES } from './dsp.js'

const QUALITIES = [
  { id: 'maj', suffix: '', intervals: { 0: 1, 4: 1, 7: 0.9, 12: 0.3 } },
  { id: 'min', suffix: 'm', intervals: { 0: 1, 3: 1, 7: 0.9, 12: 0.3 } },
  { id: 'dom7', suffix: '7', intervals: { 0: 1, 4: 1, 7: 0.75, 10: 0.7 } },
  { id: 'maj7', suffix: 'maj7', intervals: { 0: 1, 4: 1, 7: 0.7, 11: 0.7 } },
  { id: 'min7', suffix: 'm7', intervals: { 0: 1, 3: 1, 7: 0.75, 10: 0.7 } },
  { id: 'dim', suffix: 'dim', intervals: { 0: 1, 3: 1, 6: 1 } },
  { id: 'sus4', suffix: 'sus4', intervals: { 0: 1, 5: 1, 7: 0.9 } },
]

const STATE_COUNT = 12 * QUALITIES.length

/**
 * Modelo de distribuição de energia esperada por acorde, com piso de ruído.
 * Usar uma distribuição (e não uma semelhança de cosseno) evita que uma sétima
 * espúria transforme um acorde perfeito num acorde de sétima: energia que o
 * modelo não explica é penalizada, não ignorada.
 */
function templateFor(root, quality) {
  const raw = new Float64Array(12)
  for (const [semi, weight] of Object.entries(quality.intervals)) {
    const pc = (root + Number(semi)) % 12
    raw[pc] = Math.max(raw[pc], weight)
    // harmónicos 3 e 5 de cada nota caem na quinta e na terça maiores acima:
    // um acorde maior "explica" naturalmente um pouco de quinta e de terça
    // superiores, o que evita confundir tríades com acordes de sétima
    raw[(pc + 7) % 12] = Math.max(raw[(pc + 7) % 12], weight * 0.22)
    raw[(pc + 4) % 12] = Math.max(raw[(pc + 4) % 12], weight * 0.08)
  }
  let total = 0
  for (let i = 0; i < 12; i += 1) total += raw[i]
  if (total <= 0) total = 1
  const floor = 0.18
  const t = new Float64Array(12)
  for (let i = 0; i < 12; i += 1) t[i] = (1 - floor) * (raw[i] / total) + floor / 12
  return t
}

const TEMPLATES = []
for (let root = 0; root < 12; root += 1) {
  for (const q of QUALITIES) TEMPLATES.push({ root, quality: q.id, suffix: q.suffix, vector: templateFor(root, q) })
}

export function chordName(root, suffix) {
  return `${NOTE_NAMES[root]}${suffix}`
}

function chordNotes(root, qualityId) {
  const q = QUALITIES.find((x) => x.id === qualityId)
  const semis = Object.keys(q.intervals).map(Number).filter((s) => s < 12).sort((a, b) => a - b)
  return semis.map((s) => NOTE_NAMES[(root + s) % 12])
}

function cosine(a, b) {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < 12; i += 1) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

/** Pontuação de todos os estados para um frame. */
export function scoreFrame(chromaFrame, bassFrame) {
  const scores = new Float64Array(STATE_COUNT)
  let bassPc = 0
  if (bassFrame) {
    let best = -1
    for (let i = 0; i < 12; i += 1) if (bassFrame[i] > best) { best = bassFrame[i]; bassPc = i }
  }
  // croma normalizado a soma 1 (energia relativa entre classes de altura)
  let sum = 0
  for (let i = 0; i < 12; i += 1) sum += chromaFrame[i]
  const rel = new Float64Array(12)
  if (sum > 0) for (let i = 0; i < 12; i += 1) rel[i] = chromaFrame[i] / sum
  for (let s = 0; s < STATE_COUNT; s += 1) {
    const t = TEMPLATES[s]
    let v = 0
    for (let i = 0; i < 12; i += 1) if (rel[i] > 1e-6) v += rel[i] * Math.log(t.vector[i])
    if (bassFrame && bassFrame[t.root] > 0.6) v += 0.25
    // preferir a explicação mais simples: tríades antes de sétimas
    if (t.quality === 'dom7' || t.quality === 'maj7' || t.quality === 'min7') v -= 0.12
    if (t.quality === 'dim' || t.quality === 'sus4') v -= 0.08
    scores[s] = v // log-verosimilhança (negativa, maior = melhor)
  }
  return { scores, bassPc, chromaFrame }
}

// --------------------------------------------------------------- Viterbi

const circleDistance = (a, b) => {
  const d = Math.abs(a - b) % 12
  return Math.min(d, 12 - d)
}

/** Matriz de transição: continuar no mesmo acorde é o caso normal. */
function transitionMatrix() {
  const m = new Float64Array(STATE_COUNT * STATE_COUNT)
  for (let a = 0; a < STATE_COUNT; a += 1) {
    const ta = TEMPLATES[a]
    let total = 0
    const row = new Float64Array(STATE_COUNT)
    for (let b = 0; b < STATE_COUNT; b += 1) {
      const tb = TEMPLATES[b]
      let p
      if (a === b) p = 0.90
      else {
        const sameRoot = ta.root === tb.root
        const fifth = circleDistance(ta.root, tb.root) === 7 || circleDistance(ta.root, tb.root) === 5
        const near = circleDistance(ta.root, tb.root) <= 2
        const relative = circleDistance(ta.root, tb.root) === 3 || circleDistance(ta.root, tb.root) === 4
        p = sameRoot ? 0.035 : fifth ? 0.022 : relative ? 0.014 : near ? 0.010 : 0.004
        if (ta.quality === 'dom7' && tb.root === (ta.root + 5) % 12) p += 0.02 // V7 → i
      }
      row[b] = p
      total += p
    }
    for (let b = 0; b < STATE_COUNT; b += 1) m[a * STATE_COUNT + b] = Math.log(Math.max(1e-9, row[b] / total))
  }
  return m
}

const TRANSITIONS = transitionMatrix()

/**
 * Decodificação de acordes com Viterbi + suavização por duração mínima.
 * @returns {{segments:Array, frameStates:Int16Array, perFrameMargin:Float32Array}}
 */
export function decodeChords(frames, { frameRate, minDurationSec = 0.4, silence }) {
  const n = frames.length
  const stateCount = STATE_COUNT
  const obs = new Float64Array(stateCount)
  const delta = new Float64Array(stateCount)
  const prev = new Int16Array(n * stateCount).fill(-1)
  const margins = new Float32Array(n)
  const frameStates = new Int16Array(n)

  for (let f = 0; f < n; f += 1) {
    const { scores } = frames[f]
    let top = -Infinity
    let second = -Infinity
    let topIdx = 0
    for (let s = 0; s < stateCount; s += 1) {
      const v = scores[s]
      if (v > top) { second = top; top = v; topIdx = s } else if (v > second) second = v
    }
    margins[f] = top - second
    for (let s = 0; s < stateCount; s += 1) obs[s] = scores[s] * 9

    const nd = new Float64Array(stateCount)
    for (let s = 0; s < stateCount; s += 1) {
      let best = -Infinity
      let bestI = -1
      for (let p = 0; p < stateCount; p += 1) {
        const cand = delta[p] + TRANSITIONS[p * stateCount + s]
        if (cand > best) { best = cand; bestI = p }
      }
      nd[s] = best + obs[s]
      prev[f * stateCount + s] = f === 0 ? -1 : bestI
    }
    delta.set(nd)
  }

  let bestState = 0
  for (let s = 0; s < stateCount; s += 1) if (delta[s] > delta[bestState]) bestState = s
  for (let f = n - 1; f >= 0; f -= 1) {
    frameStates[f] = bestState
    if (f > 0) bestState = prev[f * stateCount + bestState]
  }

  // segmentos brutos
  let segments = []
  let start = 0
  for (let f = 1; f <= n; f += 1) {
    if (f === n || frameStates[f] !== frameStates[start]) {
      const s = frameStates[start]
      const t = TEMPLATES[s] ?? TEMPLATES[0]
      segments.push({
        startFrame: start,
        endFrame: f,
        start: start / frameRate,
        end: f / frameRate,
        state: s,
        chord: chordName(t.root, t.suffix),
        root: NOTE_NAMES[t.root],
        quality: t.quality,
        notes: chordNotes(t.root, t.quality),
        margin: mean(margins, start, f),
        score: meanScore(frames, s, start, f),
      })
      start = f
    }
  }

  // absorver segmentos curtos no vizinho mais parecido
  const minFrames = Math.max(1, Math.round(minDurationSec * frameRate))
  let changed = true
  while (changed) {
    changed = false
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i]
      if (seg.endFrame - seg.startFrame >= minFrames) continue
      const left = segments[i - 1]
      const right = segments[i + 1]
      const target = (!left ? right : !right ? left : (left.score >= right.score ? left : right))
      if (!target) continue
      target.startFrame = Math.min(target.startFrame, seg.startFrame)
      target.endFrame = Math.max(target.endFrame, seg.endFrame)
      target.start = target.startFrame / frameRate
      target.end = target.endFrame / frameRate
      segments = segments.filter((s) => s !== seg)
      changed = true
    }
  }
  // juntar vizinhos iguais
  segments = segments.filter((seg, i) => i === 0 || seg.chord !== segments[i - 1].chord)
  // recalcular médias e marcar silêncio
  for (const seg of segments) {
    seg.margin = mean(margins, seg.startFrame, seg.endFrame)
    seg.score = meanScore(frames, seg.state, seg.startFrame, seg.endFrame)
    seg.silent = Boolean(silence && isSilent(silence, seg.startFrame, seg.endFrame))
    if (seg.silent) { seg.chord = 'N'; seg.notes = [] }
  }
  segments = applyEvidenceRules(segments, frames)
  return { segments, frameStates, frameRate }
}

// Perfis de Krumhansl-Kessler: correlação do croma médio com as 24 tonalidades.
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

/** Média de `values` no intervalo de frames [from, to). */
function mean(values, from, to) {
  let sum = 0
  let n = 0
  for (let i = from; i < to; i += 1) {
    if (values[i] === undefined) continue
    sum += values[i]
    n += 1
  }
  return n ? sum / n : 0
}

/** Média da pontuação de um estado no intervalo de frames [from, to). */
function meanScore(frames, state, from, to) {
  let sum = 0
  let n = 0
  for (let f = from; f < to; f += 1) {
    const v = frames[f]?.scores?.[state]
    if (v === undefined) continue
    sum += v
    n += 1
  }
  return n ? sum / n : 0
}

/** Energia média abaixo do limiar → o trecho é silêncio (sem acorde). */
function isSilent(energy, from, to) {
  let sum = 0
  let n = 0
  for (let f = from; f < to; f += 1) {
    const v = energy[f]
    if (v === undefined) continue
    sum += v
    n += 1
  }
  return n > 0 && sum / n < 0.02
}

function pearson(a, b) {
  const n = a.length
  const ma = a.reduce((x, y) => x + y, 0) / n
  const mb = b.reduce((x, y) => x + y, 0) / n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i += 1) {
    const x = a[i] - ma
    const y = b[i] - mb
    num += x * y
    da += x * x
    db += y * y
  }
  if (!da || !db) return 0
  return num / Math.sqrt(da * db)
}

/** Tonalidade por correlação com os perfis de Krumhansl-Kessler. */
export function estimateKey(meanChroma) {
  const chroma = Array.from(meanChroma, (v) => Math.max(0, v))
  const scores = []
  for (let root = 0; root < 12; root += 1) {
    for (const [mode, profile] of [['major', KK_MAJOR], ['minor', KK_MINOR]]) {
      const rotated = profile.map((_, i) => profile[(i - root + 12) % 12])
      scores.push({
        key: `${NOTE_NAMES[root]} ${mode}`,
        root: NOTE_NAMES[root],
        rootIndex: root,
        mode,
        score: pearson(chroma, rotated),
      })
    }
  }
  scores.sort((a, b) => b.score - a.score)
  const best = scores[0]
  return {
    ...best,
    score: Math.round(best.score * 1000) / 1000,
    margin: Math.round((best.score - (scores[1]?.score ?? 0)) * 1000) / 1000,
    alternatives: scores.slice(0, 5).map((c) => ({ key: c.key, score: Math.round(c.score * 1000) / 1000 })),
  }
}

const QUALITY_NOTES = { dom7: [10], maj7: [11], min7: [10], sus4: [5], dim: [6] }
const TRIAD_FALLBACK = { dom7: 'maj', maj7: 'maj', min7: 'min', sus4: 'maj', dim: 'min' }
const TRIAD_SEMIS = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], sus4: [0, 5, 7], '5': [0, 7] }

function median(values) {
  const sorted = Array.from(values).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Contraste da nota que define a qualidade (sétima, quarta suspensa, quinta
 * diminuta) face ao nível de fundo do croma, normalizado pelos tons da tríade.
 *  ~1 → a nota está claramente lá; ~0.2 → é ruído/harmónico.
 * Um limite simples de energia não separava os casos: o próprio ruído harmónico
 * da guitarra punha a sétima quase tão alta como nos acordes de sétima reais.
 */
function qualityContrast(chroma, rootPc, quality) {
  const triad = TRIAD_SEMIS[quality === 'sus4' ? 'sus4' : TRIAD_FALLBACK[quality] ?? quality] ?? [0, 4, 7]
  const defining = QUALITY_NOTES[quality]
  if (!defining) return null
  const values = Array.from(chroma, (v) => Math.max(0, v))
  const baseline = median(values)
  const strength = triad.reduce((a, semi) => a + values[(rootPc + semi) % 12], 0) / triad.length
  const defVal = Math.max(...defining.map((semi) => values[(rootPc + semi) % 12]))
  if (strength - baseline < 1e-6) return 0
  return Math.max(0, Math.min(2, (defVal - baseline) / (strength - baseline)))
}

const QUALITY_MIN_CONTRAST = 0.5

function pitchClassMean(frames, from, to) {
  const chroma = new Float64Array(12)
  let n = 0
  for (let f = from; f < to; f += 1) {
    const frame = frames[f]?.chromaFrame
    if (!frame) continue
    for (let i = 0; i < 12; i += 1) chroma[i] += frame[i]
    n += 1
  }
  if (!n) return null
  for (let i = 0; i < 12; i += 1) chroma[i] /= n
  return chroma
}

/**
 * Uma qualidade «especial» exige que a nota que a define esteja presente.
 * Sem esta regra, harmónicos e ruído fazem aparecer sétimas em quase tudo.
 */
function applyEvidenceRules(segments, frames) {
  return segments.map((seg) => {
    const template = TEMPLATES[seg.state]
    if (!template || !QUALITY_NOTES[template.quality]) return seg
    const chroma = pitchClassMean(frames, seg.startFrame, seg.endFrame)
    if (!chroma) return seg
    const contrast = qualityContrast(chroma, template.root, template.quality)
    if (contrast === null || contrast >= QUALITY_MIN_CONTRAST) return seg
    const fallback = TRIAD_FALLBACK[template.quality]
    const next = TEMPLATES.find((t) => t.root === template.root && t.quality === fallback)
    if (!next) return seg
    return {
      ...seg,
      chord: chordName(next.root, next.suffix),
      root: NOTE_NAMES[next.root],
      quality: next.quality,
      notes: chordNotes(next.root, next.quality),
      evidenceRule: `«${template.quality}» simplificado: a nota que a define não se distingue do fundo (contraste ${contrast.toFixed(2)})`,
    }
  })
}

/**
 * O passo inverso: tríades que na verdade têm sétima. Só se aceita a sétima
 * quando esta contrasta com o fundo **e** o acorde resultante é diatónico à
 * tonalidade detectada — assim não se inventam sétimas fora do campo harmónico.
 */
export function refineChordQualities(segments, frames, key) {
  const scale = key?.mode === 'minor' ? MINOR_SCALE_REF : MAJOR_SCALE_REF
  const keyRoot = key?.rootIndex ?? -1
  return segments.map((seg) => {
    const template = TEMPLATES[seg.state]
    if (!template || template.quality !== 'maj' && template.quality !== 'min') return seg
    const chroma = pitchClassMean(frames, seg.startFrame, seg.endFrame)
    if (!chroma) return seg
    for (const quality of template.quality === 'maj' ? ['maj7', 'dom7'] : ['min7']) {
      const contrast = qualityContrast(chroma, template.root, quality)
      if (contrast === null || contrast < 0.7) continue
      const next = TEMPLATES.find((t) => t.root === template.root && t.quality === quality)
      if (!next) continue
      // a sétima tem de ser diatónica à tonalidade
      const seventhSemi = quality === 'maj7' ? 11 : 10
      const seventhPc = (template.root + seventhSemi) % 12
      if (keyRoot >= 0 && !scale.includes(((seventhPc - keyRoot) % 12 + 12) % 12)) continue
      return {
        ...seg,
        chord: chordName(next.root, next.suffix),
        quality: next.quality,
        notes: chordNotes(next.root, next.quality),
        evidenceRule: `sétima acrescentada: contraste ${contrast.toFixed(2)} e nota diatónica à tonalidade`,
      }
    }
    return seg
  })
}

const MAJOR_SCALE_REF = [0, 2, 4, 5, 7, 9, 11]
const MINOR_SCALE_REF = [0, 2, 3, 5, 7, 8, 10]

export function diatonicFit(segments, key) {
  const majorScale = [0, 2, 4, 5, 7, 9, 11]
  const minorScale = [0, 2, 3, 5, 7, 8, 10]
  const scale = key.mode === 'minor' ? minorScale : majorScale
  let total = 0
  let inside = 0
  for (const seg of segments) {
    if (seg.chord === 'N') continue
    const dur = seg.end - seg.start
    total += dur
    const rootIdx = NOTE_NAMES.indexOf(seg.root)
    if (scale.includes(((rootIdx - key.rootIndex) % 12 + 12) % 12)) inside += dur
  }
  return total > 0 ? inside / total : 0
}

// ---------------------------------------------------------------- secções

function avgChroma(frames) {
  const out = new Float64Array(12)
  for (const f of frames) for (let i = 0; i < 12; i += 1) out[i] += f[i] ?? 0
  const n = frames.length || 1
  for (let i = 0; i < 12; i += 1) out[i] /= n
  return out
}

function simCos(a, b) {
  return cosine(a, b)
}

/**
 * Segmentação por novidade no croma sincronizado às batidas (kernel em
 * tabuleiro de xadrez). As etiquetas (A/B/C…) são agrupamentos por semelhança
 * harmónica — não são nomes de secção confirmados por uma fonte musical.
 */
export function findSections(chroma, times, beatTimes, { minSectionSec = 8, radius = 4 } = {}) {
  if (!beatTimes || beatTimes.length < radius * 2 + 2 || !chroma.length) return []
  // croma médio por batida
  const beatChroma = []
  const beatAt = []
  let frameIdx = 0
  for (let b = 0; b < beatTimes.length - 1; b += 1) {
    const t0 = beatTimes[b]
    const t1 = beatTimes[b + 1]
    while (frameIdx < chroma.length && times[frameIdx] < t0) frameIdx += 1
    const frames = []
    let k = frameIdx
    while (k < chroma.length && times[k] < t1) { frames.push(chroma[k]); k += 1 }
    if (!frames.length) continue
    beatChroma.push(avgChroma(frames))
    beatAt.push(t0)
  }
  if (beatChroma.length < radius * 2 + 2) return []

  const gauss = (u, v) => Math.exp(-(u * u + v * v) / (2 * (radius / 1.5) ** 2))
  const novelty = []
  for (let i = radius; i < beatChroma.length - radius; i += 1) {
    let acc = 0
    for (let u = -radius; u <= radius; u += 1) {
      for (let v = -radius; v <= radius; v += 1) {
        const sgn = Math.sign(u) * Math.sign(v)
        if (!sgn) continue
        acc += sgn * gauss(u, v) * simCos(beatChroma[i + u - 1] ?? beatChroma[i], beatChroma[i + v] ?? beatChroma[i])
      }
    }
    novelty.push({ beat: i, at: beatAt[i], value: acc })
  }
  if (!novelty.length) return []
  const values = novelty.map((n) => n.value)
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1e-6
  const threshold = mean + 0.6 * sd
  const minBeats = Math.max(2, Math.round(minSectionSec / Math.max(0.2, (beatTimes[beatTimes.length - 1] - beatTimes[0]) / (beatTimes.length - 1))))

  const boundaries = [0]
  let lastBeat = -Infinity
  for (const n of novelty) {
    if (n.value < threshold) continue
    if (n.beat - lastBeat < minBeats) continue
    if (n.beat >= beatChroma.length - 1) continue
    boundaries.push(n.beat)
    lastBeat = n.beat
  }
  if (boundaries.length === 1) return []

  const sections = []
  for (let i = 0; i < boundaries.length; i += 1) {
    const from = boundaries[i]
    const to = boundaries[i + 1] ?? beatChroma.length - 1
    if (to <= from) continue
    const start = beatAt[from] ?? 0
    const end = i === boundaries.length - 1 ? Math.max(beatTimes[beatTimes.length - 1], beatAt[to] ?? start) : beatAt[to]
    sections.push({
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      chroma: avgChroma(beatChroma.slice(from, to)),
      strength: Math.round((values[Math.min(values.length - 1, from)] ?? 0) * 1000) / 1000,
    })
  }

  // etiquetas por semelhança (A, B, C…)
  const reps = []
  const LETTERS = 'ABCDEFGH'
  for (const s of sections) {
    let label = null
    for (let r = 0; r < reps.length; r += 1) {
      if (simCos(s.chroma, reps[r]) >= 0.9) { label = LETTERS[r]; break }
    }
    if (!label) { label = LETTERS[reps.length] ?? '?'; reps.push(s.chroma) }
    s.label = label
    delete s.chroma
  }

  // juntar secções consecutivas com a mesma etiqueta
  const merged = []
  for (const s of sections) {
    const prev = merged[merged.length - 1]
    if (prev && prev.label === s.label) { prev.end = s.end; continue }
    merged.push({ ...s })
  }
  return merged.map((s) => ({
    start: s.start, end: s.end, label: s.label,
    basis: 'estimated-analysis',
    confidence: s.strength > 0.35 ? 'média' : 'baixa',
    note: 'Agrupamento por semelhança harmónica; não é um nome de secção confirmado.',
  }))
}

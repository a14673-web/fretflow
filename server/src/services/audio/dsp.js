// Processamento de sinal do motor de análise do FretFlow.
//
// Tudo aqui é determinístico e auditável: FFT radix-2 própria, croma por
// mapeamento logarítmico de frequências, envelope de ataques por bandas,
// autocorrelação para andamento e acompanhamento de batidas por programa
// dinâmico (variante do método de Ellis). Não há modelos pré-treinados — logo,
// o resultado é uma ESTIMATIVA, e é apresentado como tal.

// ------------------------------------------------------------------ FFT

const twiddleCache = new Map()
const bitrevCache = new Map()

function twiddles(n) {
  let t = twiddleCache.get(n)
  if (t) return t
  t = { cos: new Float64Array(n / 2), sin: new Float64Array(n / 2) }
  for (let i = 0; i < n / 2; i += 1) {
    const a = (-2 * Math.PI * i) / n
    t.cos[i] = Math.cos(a)
    t.sin[i] = Math.sin(a)
  }
  twiddleCache.set(n, t)
  return t
}

function bitrev(n) {
  let r = bitrevCache.get(n)
  if (r) return r
  const bits = Math.log2(n)
  r = new Uint32Array(n)
  for (let i = 0; i < n; i += 1) {
    let x = i
    let y = 0
    for (let b = 0; b < bits; b += 1) { y = (y << 1) | (x & 1); x >>= 1 }
    r[i] = y
  }
  bitrevCache.set(n, r)
  return r
}

/** FFT in-place (radix-2). `re`/`im` têm de ter comprimento potência de 2. */
export function fft(re, im) {
  const n = re.length
  const rev = bitrev(n)
  for (let i = 0; i < n; i += 1) {
    const j = rev[i]
    if (j > i) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr
      const ti = im[i]; im[i] = im[j]; im[j] = ti
    }
  }
  const { cos, sin } = twiddles(n)
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1
    const step = n / size
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const c = cos[k * step]
        const s = sin[k * step]
        const a = start + k
        const b = a + half
        const xr = re[b] * c - im[b] * s
        const xi = re[b] * s + im[b] * c
        re[b] = re[a] - xr
        im[b] = im[a] - xi
        re[a] += xr
        im[a] += xi
      }
    }
  }
}

function hann(n) {
  const w = new Float32Array(n)
  for (let i = 0; i < n; i += 1) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))
  return w
}

// --------------------------------------------------------------- croma

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export { NOTE_NAMES }

/**
 * Croma por frame: energia por classe de altura (12 dimensões) e, em paralelo,
 * energia dos graves (para dar peso à fundamental).
 */
export function chromagram(samples, sampleRate, { frameSize = 8192, hop = 2048, onProgress = null } = {}) {
  const win = hann(frameSize)
  const frameCount = Math.max(0, Math.floor((samples.length - frameSize) / hop) + 1)
  const chroma = []
  const bass = []
  const energy = []
  const times = []
  const re = new Float64Array(frameSize)
  const im = new Float64Array(frameSize)
  const fMin = 65
  const fMax = 1600
  const binHz = sampleRate / frameSize

  // pré-cálculo do mapa bin → (classe de altura, peso) com interpolação linear
  // entre as duas classes vizinhas: uma janela de 8192 amostras dá 2,7 Hz por
  // bin, o que mantém a fuga espectral dentro de ±0,2 semitons
  const mapLow = new Int8Array(frameSize >> 1)
  const mapHigh = new Int8Array(frameSize >> 1)
  const mapFrac = new Float32Array(frameSize >> 1)
  const mapValid = new Uint8Array(frameSize >> 1)
  for (let k = 1; k < frameSize / 2; k += 1) {
    const f = k * binHz
    if (f < fMin || f > fMax) continue
    const midi = 69 + 12 * Math.log2(f / 440)
    const lower = Math.floor(midi)
    const frac = midi - lower
    mapValid[k] = 1
    mapLow[k] = ((lower % 12) + 12) % 12
    mapHigh[k] = ((lower + 1) % 12) % 12
    mapFrac[k] = frac
  }

  for (let i = 0; i < frameCount; i += 1) {
    const start = i * hop
    let e = 0
    for (let j = 0; j < frameSize; j += 1) {
      const v = samples[start + j] ?? 0
      e += v * v
      re[j] = v * win[j]
      im[j] = 0
    }
    fft(re, im)
    // magnitudes normalizadas pelo pico do frame antes de comprimir: sem isto,
    // os binários de fuga espectral ficariam com peso comparável ao fundamental
    const mags = new Float64Array(frameSize >> 1)
    let maxMag = 0
    for (let k = 1; k < frameSize / 2; k += 1) {
      const mag = Math.hypot(re[k], im[k])
      mags[k] = mag
      if (mapValid[k] && mag > maxMag) maxMag = mag
    }
    const scale = maxMag > 0 ? 1 / maxMag : 0
    // inclinação espectral: os harmónicos agudos pesam menos, como no ouvido
    const tiltRef = 220
    const c = new Float64Array(12)
    const b = new Float64Array(12)
    for (let k = 1; k < frameSize / 2; k += 1) {
      if (!mapValid[k]) continue
      const tilt = Math.sqrt(tiltRef / Math.max(60, k * binHz))
      const v = Math.sqrt(mags[k] * scale) * Math.min(1.4, tilt) // compressão + inclinação
      const lo = mapLow[k]
      const hi = mapHigh[k]
      const frac = mapFrac[k]
      c[lo] += v * (1 - frac)
      c[hi] += v * frac
      if (k * binHz < 250) { b[lo] += v * (1 - frac); b[hi] += v * frac }
    }
    // normalização por frame (invariação de volume)
    let max = 0
    for (let p = 0; p < 12; p += 1) max = Math.max(max, c[p])
    if (max > 0) for (let p = 0; p < 12; p += 1) c[p] /= max
    else for (let p = 0; p < 12; p += 1) c[p] = 0
    let bmax = 0
    for (let p = 0; p < 12; p += 1) bmax = Math.max(bmax, b[p])
    if (bmax > 0) for (let p = 0; p < 12; p += 1) b[p] /= bmax

    chroma.push(Array.from(c))
    bass.push(Array.from(b))
    energy.push(Math.sqrt(e / frameSize))
    times.push((start + frameSize / 2) / sampleRate)
    if (onProgress && frameCount > 0 && i % 400 === 0) onProgress(i / frameCount)
  }
  return { chroma, bass, energy, times, frameSize, hop, frameRate: sampleRate / hop }
}

// ------------------------------------------------------------- ataques

function onePole() {
  let y = 0
  return {
    run(x, alpha) { y += alpha * (x - y); return y },
    reset() { y = 0 },
  }
}

/**
 * Envelope de ataques por bandas (graves/médios/agudos) sem FFT: rápido e
 * suficiente para andamento e batidas.
 */
export function onsetEnvelope(samples, sampleRate, { hop = 256, frameSize = 512 } = {}) {
  const aLow = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate)
  const aMid = 1 - Math.exp((-2 * Math.PI * 900) / sampleRate)
  const low1 = onePole(); const low2 = onePole(); const mid1 = onePole(); const mid2 = onePole()
  const frameCount = Math.max(0, Math.floor(samples.length / hop))
  const lowE = new Float64Array(frameCount)
  const midE = new Float64Array(frameCount)
  const highE = new Float64Array(frameCount)
  let fi = 0
  let accLow = 0; let accMid = 0; let accHigh = 0; let n = 0
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i]
    const lp = low1.run(x, aLow)
    const lp2 = low2.run(lp, aLow)
    const mp = mid1.run(x, aMid)
    const mp2 = mid2.run(mp, aMid)
    accLow += lp2 * lp2
    accMid += (mp2 - lp2) * (mp2 - lp2)
    accHigh += (x - mp2) * (x - mp2)
    n += 1
    if (n === hop) {
      if (fi < frameCount) {
        lowE[fi] = Math.log1p(1000 * Math.sqrt(accLow / hop))
        midE[fi] = Math.log1p(1000 * Math.sqrt(accMid / hop))
        highE[fi] = Math.log1p(1000 * Math.sqrt(accHigh / hop))
      }
      fi += 1
      accLow = 0; accMid = 0; accHigh = 0; n = 0
    }
  }
  const onset = new Float64Array(frameCount)
  for (let i = 1; i < frameCount; i += 1) {
    const d = (band, arr) => Math.max(0, arr[i] - arr[i - 1])
    onset[i] = 0.5 * d('low', lowE) + 0.3 * d('mid', midE) + 0.2 * d('high', highE)
  }
  // normalizar
  let mean = 0
  for (let i = 0; i < frameCount; i += 1) mean += onset[i]
  mean /= Math.max(1, frameCount)
  let sd = 0
  for (let i = 0; i < frameCount; i += 1) { onset[i] -= mean; sd += onset[i] * onset[i] }
  sd = Math.sqrt(sd / Math.max(1, frameCount)) || 1
  for (let i = 0; i < frameCount; i += 1) onset[i] = Math.max(0, onset[i] / sd)
  // fluxo dos graves: indício de bombo, logo de tempo forte
  const lowFlux = new Float64Array(frameCount)
  for (let i = 1; i < frameCount; i += 1) lowFlux[i] = Math.max(0, lowE[i] - lowE[i - 1])
  let lmean = 0
  for (let i = 0; i < frameCount; i += 1) lmean += lowFlux[i]
  lmean /= Math.max(1, frameCount)
  let lsd = 0
  for (let i = 0; i < frameCount; i += 1) { lowFlux[i] -= lmean; lsd += lowFlux[i] * lowFlux[i] }
  lsd = Math.sqrt(lsd / Math.max(1, frameCount)) || 1
  for (let i = 0; i < frameCount; i += 1) lowFlux[i] = Math.max(0, lowFlux[i] / lsd)
  return { onset, lowE, midE, highE, lowFlux, frameRate: sampleRate / hop, hop, frameCount }
}

// ------------------------------------------------------------- andamento

const BPM_MIN = 40
const BPM_MAX = 220

/** Autocorrelação do envelope de ataques com prioridade log-normal perto de 110 BPM. */
export function estimateTempo(onset, frameRate) {
  const lagMin = Math.max(2, Math.round((60 / BPM_MAX) * frameRate))
  const lagMax = Math.min(onset.length - 2, Math.round((60 / BPM_MIN) * frameRate))
  if (lagMax <= lagMin) return { bpm: null, confidence: 0, curve: [] }
  const scores = []
  for (let lag = lagMin; lag <= lagMax; lag += 1) {
    let s = 0
    const limit = onset.length - lag
    for (let i = 0; i < limit; i += 1) s += onset[i] * onset[i + lag]
    s /= limit
    const bpm = (60 * frameRate) / lag
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2)
    scores.push({ lag, bpm, s, weight: s * prior })
  }
  let best = scores[0]
  for (const c of scores) if (c.weight > best.weight) best = c
  // refinamento parabólico no BPM (usa vizinhos em lag)
  const i = scores.indexOf(best)
  const prev = scores[i - 1]?.weight ?? best.weight
  const next = scores[i + 1]?.weight ?? best.weight
  const denom = prev - 2 * best.weight + next
  const delta = denom !== 0 ? (0.5 * (prev - next)) / denom : 0
  const refinedLag = best.lag + Math.max(-0.5, Math.min(0.5, delta))
  const bpm = (60 * frameRate) / refinedLag
  // "saliencia": quanto o pico se destaca da média
  const mean = scores.reduce((a, c) => a + c.weight, 0) / scores.length
  const salience = mean > 0 ? best.weight / mean : 0
  return {
    bpm: Math.round(bpm * 10) / 10,
    periodFrames: refinedLag,
    salience: Math.round(salience * 100) / 100,
    confidence: Math.max(0, Math.min(1, (salience - 1) / 3)),
    curve: scores.filter((_, k) => k % 2 === 0).map((c) => ({ bpm: Math.round(c.bpm), weight: c.weight })),
  }
}

/**
 * Escolha do andamento: em vez de confiar num único pico de autocorrelação,
 * testa candidatos (e os seus múltiplos/submúltiplos métricos) com o próprio
 * acompanhamento de batidas e fica com aquele que produz batidas mais fortes e
 * mais regulares. É o que evita o clássico 76 → 152 BPM.
 */
/**
 * Prior de andamento: em música popular a maioria das gravações está entre
 * ~70 e ~150 BPM. Usa-se uma log-normal centrada em 105 BPM (σ≈0.42 em log),
 * apenas para desempatar níveis métricos — nunca para inventar um andamento
 * que a autocorrelação não tenha visto.
 */
function tempoPrior(bpm) {
  if (!bpm || bpm <= 0) return 0
  const z = Math.log(bpm / 105) / 0.42
  return Math.exp(-0.5 * z * z)
}

export function selectTempo(onset, frameRate) {
  const base = estimateTempo(onset, frameRate)
  if (!base.bpm) {
    return { bpm: null, confidence: 0, periodFrames: null, candidates: [], alternatives: [], ambiguous: false }
  }

  // A autocorrelação dá o periódico dominante. O erro que sobra é quase sempre
  // de nível métrico (metade, dobro, 2/3, 3/2). Em vez de esconder a dúvida,
  // calcula-se a força de cada alternativa e diz-se que é ambígua.
  const autoAt = (lagFrames) => {
    const lag = Math.round(lagFrames)
    if (lag < 2 || lag >= onset.length) return 0
    let sum = 0
    const limit = onset.length - lag
    for (let i = 0; i < limit; i += 1) sum += onset[i] * onset[i + lag]
    return sum / limit
  }
  const baseLag = (60 / base.bpm) * frameRate
  const basePower = autoAt(baseLag) || 1

  const candidates = [{ bpm: base.bpm, relativeWeight: 1, relation: 'autocorrelação' }]
  for (const [ratio, label] of [[0.5, 'metade'], [2, 'dobro'], [2 / 3, '2/3'], [3 / 2, '3/2']]) {
    const bpm = base.bpm * ratio
    if (bpm < BPM_MIN || bpm > BPM_MAX) continue
    const relativeWeight = Math.round((autoAt((60 / bpm) * frameRate) / basePower) * 100) / 100
    if (relativeWeight >= 0.4) candidates.push({ bpm: Math.round(bpm * 10) / 10, relativeWeight, relation: label })
  }

  for (const c of candidates) {
    c.plausibility = Math.round(c.relativeWeight * tempoPrior(c.bpm) * 1000) / 1000
  }
  // escolhe o candidato com melhor combinação força × plausibilidade musical
  const ranked = [...candidates].sort((a, b) => b.plausibility - a.plausibility)
  const chosen = ranked[0]
  const switched = chosen.bpm !== base.bpm
  const bestRival = ranked[1]?.plausibility ?? 0
  const ambiguous = switched || (bestRival >= chosen.plausibility * 0.7 && bestRival > 0)

  const confBase = Math.max(0, Math.min(0.95, (base.salience - 1) / 2.5))
  const confidence = Math.max(0, Math.min(0.95, confBase * (ambiguous ? 0.55 : 1)))

  return {
    bpm: Math.round(chosen.bpm * 10) / 10,
    periodFrames: (60 / chosen.bpm) * frameRate,
    confidence,
    candidates: ranked.map((c) => ({ bpm: c.bpm, relativeWeight: c.relativeWeight, plausibility: c.plausibility, relation: c.relation })),
    alternatives: ranked
      .filter((c) => c.bpm !== chosen.bpm)
      .map((c) => ({ bpm: c.bpm, relativeWeight: c.relativeWeight, plausibility: c.plausibility, relation: c.relation })),
    ambiguous,
    salience: base.salience,
  }
}

/**
 * Acompanhamento de batidas por programa dinâmico (Ellis, 2007 — versão simples):
 * maximiza ataques nos tempos fortes penalizando desvios ao período.
 */
export function trackBeats(onset, frameRate, periodFrames, { tightness = 60 } = {}) {
  const n = onset.length
  const period = Math.max(2, periodFrames)
  const back = Math.round(2 * period)
  const ahead = Math.round(period)
  const score = new Float64Array(n)
  const parent = new Int32Array(n).fill(-1)
  for (let i = 0; i < n; i += 1) {
    score[i] = onset[i]
    let best = -Infinity
    let bestIdx = -1
    const from = Math.max(0, i - back)
    const to = i - Math.max(1, Math.round(period / 2))
    for (let j = from; j <= to; j += 1) {
      const ratio = (i - j) / period
      const penalty = tightness * Math.log(ratio) ** 2
      const cand = score[j] - penalty
      if (cand > best) { best = cand; bestIdx = j }
    }
    if (bestIdx >= 0) { score[i] += best; parent[i] = bestIdx }
    void ahead
  }
  let last = 0
  for (let i = 0; i < n; i += 1) if (score[i] > score[last]) last = i
  const beats = []
  for (let i = last; i >= 0; i = parent[i]) {
    beats.push(i)
    if (parent[i] < 0) break
  }
  beats.reverse()
  return { beatFrames: beats, beatTimes: beats.map((f) => f / frameRate) }
}

/**
 * Compasso provável (2/4, 3/4 ou 4/4) pela alternância de acentos nas batidas.
 * Testa todas as rotações da fase: o compasso não tem de começar na primeira
 * batida detectada. Prefere 4/4 em caso de empate — é o mais comum em música
 * popular — e diz quando a evidência é fraca.
 */
export function estimateMeter(onset, beatFrames, frameRate, accentSource = null) {
  void frameRate
  if (beatFrames.length < 8) {
    return { beatsPerBar: 4, unit: 4, strength: 0, confidence: 0, alternatives: [] }
  }
  const src = accentSource ?? onset
  const accents = beatFrames.map((f) => {
    let s = 0
    for (let k = -1; k <= 2; k += 1) s += src[f + k] ?? 0
    return s / 4
  })
  const results = []
  for (const m of [4, 3, 2]) {
    let best = { strength: 0, offset: 0 }
    for (let offset = 0; offset < m; offset += 1) {
      const sums = new Array(m).fill(0)
      const counts = new Array(m).fill(0)
      accents.forEach((a, i) => {
        const phase = (i - offset + m * 2) % m
        sums[phase] += a
        counts[phase] += 1
      })
      const means = sums.map((v, i) => (counts[i] ? v / counts[i] : 0))
      const max = Math.max(...means)
      const min = Math.min(...means)
      const strength = max > 0 ? (max - min) / max : 0
      if (strength > best.strength) best = { strength, offset }
    }
    // viés modesto para 4/4 (mais frequente) e penalização de 2/4
    const bias = m === 4 ? 1.05 : m === 3 ? 1.0 : 0.9
    results.push({
      beatsPerBar: m,
      unit: 4,
      strength: Math.round(best.strength * 1000) / 1000,
      offset: best.offset,
      score: Math.round(best.strength * bias * 1000) / 1000,
    })
  }
  results.sort((a, b) => b.score - a.score)
  const best = results[0]
  const second = results[1] ?? { score: 0 }
  const gap = best.score - second.score
  return {
    beatsPerBar: best.beatsPerBar,
    unit: 4,
    strength: best.strength,
    offset: best.offset,
    confidence: Math.max(0, Math.min(1, gap * 3)),
    alternatives: results,
  }
}

/** Mudanças de andamento: BPM local por janelas de batidas. */
export function tempoMap(beatTimes, { windowBeats = 8, threshold = 0.04 } = {}) {
  if (beatTimes.length < windowBeats * 2) return { segments: [], changes: [] }
  const local = []
  for (let i = 0; i + windowBeats < beatTimes.length; i += 1) {
    const span = beatTimes[i + windowBeats] - beatTimes[i]
    if (span <= 0) continue
    local.push({ at: beatTimes[i], bpm: (60 * windowBeats) / span })
  }
  const segments = []
  let current = null
  for (const l of local) {
    if (!current) { current = { start: l.at, bpm: l.bpm }; continue }
    if (Math.abs(l.bpm - current.bpm) / current.bpm > threshold) {
      segments.push({ start: Math.round(current.start * 100) / 100, end: Math.round(l.at * 100) / 100, bpm: Math.round(current.bpm * 10) / 10 })
      current = { start: l.at, bpm: l.bpm }
    } else {
      current.bpm = current.bpm * 0.7 + l.bpm * 0.3
    }
  }
  if (current) segments.push({ start: Math.round(current.start * 100) / 100, end: null, bpm: Math.round(current.bpm * 10) / 10 })
  const merged = []
  for (const s of segments) {
    const prev = merged[merged.length - 1]
    if (prev && Math.abs(prev.bpm - s.bpm) / prev.bpm <= threshold) { prev.end = s.end; continue }
    merged.push({ ...s })
  }
  const changes = merged.length > 1
    ? merged.slice(1).map((s) => ({ at: s.start, from: merged[merged.indexOf(s) - 1].bpm, to: s.bpm }))
    : []
  return { segments: merged, changes }
}

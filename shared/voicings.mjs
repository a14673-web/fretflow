// FretFlow :: motor de acordes e de vozes na guitarra.
//
// Tudo aqui é derivado de intervalos reais e da afinação pedida — não há
// posições copiadas de sítios nem inventadas «a olho». Uma posição só é aceite
// se: todas as notas pertencerem ao acorde, os intervalos essenciais estiverem
// presentes, a mão couber (máx. 4 dedos e 4 casas de extensão) e a fundamental
// estiver no baixo (posições invertidas são marcadas como tal).

import {
  CHORD_FORMULAS, CHORD_SUFFIX, TUNINGS, noteToMidi, midiToNote, pcName, noteIndex,
} from './music.mjs'

// ------------------------------------------------------------------ nomes

// Variantes de nomenclatura reconhecidas e escritas de forma canónica.
export const QUALITY_ALIASES = {
  major: ['', 'maj', 'M'],
  minor: ['m', 'min', '-'],
  dom7: ['7', 'dom7'],
  maj7: ['maj7', 'M7', 'Δ7', 'ma7'],
  min7: ['m7', 'min7', '-7'],
  minmaj7: ['mMaj7', 'mM7', 'minMaj7', '-Δ7'],
  dim: ['dim', '°', 'o'],
  dim7: ['dim7', '°7', 'o7'],
  aug: ['aug', '+', '#5'],
  sus2: ['sus2', '2'],
  sus4: ['sus4', 'sus', '4'],
  six: ['6', 'add6'],
  min6: ['m6', 'min6', '-6'],
  nine: ['9', 'dom9'],
  maj9: ['maj9', 'M9', 'Δ9'],
  min9: ['m9', 'min9', '-9'],
  add9: ['add9', '2', 'add2'],
  m7b5: ['m7b5', 'min7b5', 'ø', 'ø7', 'half-dim'],
  five: ['5', 'power'],
}

// O mapa é sensível a maiúsculas: em cifra, 'M7' é sétima maior e 'm7' é menor.
const SUFFIX_TO_QUALITY = (() => {
  const map = new Map()
  for (const [quality, list] of Object.entries(QUALITY_ALIASES)) {
    for (const alias of list) {
      if (!map.has(alias)) map.set(alias, quality)
    }
  }
  map.set('', 'major')
  return map
})()

// Só se tenta ignorar maiúsculas em sufixos de várias letras (maj7, min, dim, sus…),
// nunca em 'M' vs 'm' — aí a diferença é musical, não tipográfica.
function lookupQuality(suffix) {
  if (SUFFIX_TO_QUALITY.has(suffix)) return SUFFIX_TO_QUALITY.get(suffix)
  const lower = suffix.toLowerCase()
  if (SUFFIX_TO_QUALITY.has(lower) && lower.length > 1) return SUFFIX_TO_QUALITY.get(lower)
  return null
}

const ROOT_RE = /^([A-Ga-g])([#b♯♭]?)/

/**
 * Lê um símbolo de acorde: 'C', 'C#m7', 'Bbmaj9', 'C/E', 'N'.
 * Devolve {rootPc, quality, bassPc, written, canonical} ou null.
 */
export function parseChordSymbol(input) {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  // 'N', 'N.C.' e 'NC' são silêncio (nenhum acorde); 'C' é o acorde de dó maior
  if (/^(n|n\.?c\.?|none|silencio|silêncio)$/i.test(raw)) {
    return { rootPc: null, quality: 'silence', written: raw, canonical: 'N' }
  }
  const [chordPart, bassPart] = raw.split('/')
  const m = ROOT_RE.exec(chordPart)
  if (!m) return null
  const letter = m[1].toUpperCase()
  const accidental = m[2].replace('♯', '#').replace('♭', 'b')
  const rootPc = noteIndex(letter + accidental)
  if (rootPc < 0) return null
  const suffix = chordPart.slice(m[0].length).trim()
  const quality = lookupQuality(suffix)
  if (!quality) return null
  let bassPc = null
  if (bassPart) {
    const bm = ROOT_RE.exec(bassPart.trim())
    if (bm) bassPc = noteIndex(bm[1].toUpperCase() + (bm[2] ?? '').replace('♯', '#').replace('♭', 'b'))
  }
  return {
    rootPc,
    quality,
    bassPc,
    written: raw,
    canonical: chordSymbol(rootPc, quality, { bassPc, preferFlats: accidental === 'b' }),
  }
}

/** Nome canónico do acorde: 'C', 'A#m7', 'C/E'. */
export function chordSymbol(rootPc, quality, { preferFlats = false, bassPc = null } = {}) {
  if (rootPc == null) return 'N'
  const root = pcName(rootPc, preferFlats)
  const suffix = CHORD_SUFFIX[quality] ?? ''
  const base = `${root}${suffix}`
  if (bassPc == null || bassPc === rootPc) return base
  return `${base}/${pcName(bassPc, preferFlats)}`
}

/** Todas as escritas alternativas do mesmo acorde (nomenclatura). */
export function chordAliases(rootPc, quality, { preferFlats = false } = {}) {
  const root = pcName(rootPc, preferFlats)
  const list = QUALITY_ALIASES[quality] ?? ['']
  return [...new Set(list.map((suffix) => `${root}${suffix}`).filter((name) => name !== `${root}${CHORD_SUFFIX[quality] ?? ''}`))]
}

/** Notas do acorde com nomes reais (inclui a fundamental uma vez). */
export function chordTones(rootPc, quality, preferFlats = false) {
  const formula = CHORD_FORMULAS[quality] ?? CHORD_FORMULAS.major
  return formula.intervals.map((semi) => ({
    semitone: semi,
    pitchClass: ((rootPc + semi) % 12 + 12) % 12,
    name: pcName(rootPc + semi, preferFlats),
    interval: semi,
  }))
}

// -------------------------------------------------------------- validação

const MAX_FINGERS = 4
const MAX_SPAN = 4
const MIN_SOUNDING = 4

/**
 * Valida uma posição de guitarra contra o acorde e a afinação.
 * Devolve {ok, problems[], stats} — nunca lança.
 */
export function validateVoicing(voicing, { rootPc, quality, tuning = 'standard', capo = 0 }) {
  const problems = []
  const tuningNotes = TUNINGS[tuning]?.notes
  if (!tuningNotes) return { ok: false, problems: ['afinação desconhecida'], stats: null }
  const strings = tuningNotes.length
  const frets = Array.isArray(voicing?.frets) ? voicing.frets : []
  if (frets.length !== strings) problems.push(`tem ${frets.length} valores para ${strings} cordas`)

  const formula = CHORD_FORMULAS[quality] ?? CHORD_FORMULAS.major
  const requiredPcs = new Set(formula.intervals.map((i) => ((rootPc + i) % 12 + 12) % 12))
  const essential = new Set((formula.essential ?? formula.intervals).map((i) => ((rootPc + i) % 12 + 12) % 12))

  const sounding = []
  const seen = new Set()
  frets.forEach((fret, index) => {
    if (!Number.isFinite(fret) || fret < 0) return
    if (fret > 24) problems.push(`traste ${fret} fora do braço`)
    const midi = noteToMidi(tuningNotes[index]) + capo + fret
    const pc = ((midi % 12) + 12) % 12
    seen.add(pc)
    // convenção: corda 1 = mais aguda; o array de trastes vai da 6.ª para a 1.ª
    sounding.push({ string: frets.length - index, fret, midi, note: midiToNote(midi), pc })
  })

  if (sounding.length < Math.min(MIN_SOUNDING, frets.length)) problems.push(`só ${sounding.length} cordas a soar`)

  const outside = sounding.filter((s) => !requiredPcs.has(s.pc))
  if (outside.length) {
    problems.push(`notas fora do acorde: ${[...new Set(outside.map((s) => pcName(s.pc)))].join(', ')}`)
  }
  const missing = [...essential].filter((pc) => !seen.has(pc))
  if (missing.length) problems.push(`faltam intervalos essenciais: ${missing.map((pc) => pcName(pc)).join(', ')}`)

  const fretted = frets.map((fret, index) => ({ fret, index })).filter((p) => Number.isFinite(p.fret) && p.fret > 0)
  const minFret = fretted.length ? Math.min(...fretted.map((p) => p.fret)) : 0
  const maxFret = fretted.length ? Math.max(...fretted.map((p) => p.fret)) : 0
  const span = maxFret - minFret
  if (span > MAX_SPAN) problems.push(`extensão de ${span} casas (máx. ${MAX_SPAN})`)

  // dedos: cada traste diferente = um dedo; uma pestana conta como um
  const distinctFrets = [...new Set(fretted.map((p) => p.fret))]
  const barres = barresOf(frets, strings)
  const fingers = distinctFrets.length + Math.max(0, barres.length - distinctFrets.filter((f) => barres.some((b) => b.fret === f)).length)
  if (fingers > MAX_FINGERS) problems.push(`${fingers} dedos (máx. ${MAX_FINGERS})`)

  // a fundamental deve estar no baixo (senão é inversão — aceitável mas marcado)
  const bass = sounding[0]
  const inversion = bass && bass.pc !== ((rootPc % 12) + 12) % 12
  if (inversion) problems.push(`baixo em ${pcName(bass.pc)} (inversão)`)

  return {
    ok: problems.length === 0,
    problems,
    stats: {
      sounding: sounding.length,
      muted: frets.filter((f) => !Number.isFinite(f) || f < 0).length,
      openStrings: frets.filter((f) => f === 0).length,
      minFret,
      maxFret,
      span,
      fingers,
      barres,
      bass: bass?.note ?? null,
      bassPc: bass?.pc ?? null,
      inversion,
      notes: sounding.map((s) => ({ string: s.string, fret: s.fret, note: s.note, pc: pcName(s.pc) })),
    },
  }
}

/** Pestanas: cordas seguidas no mesmo traste, com pelo menos 2 cordas. */
function barresOf(frets, strings = 6) {
  const byFret = new Map()
  frets.forEach((fret, index) => {
    if (!Number.isFinite(fret) || fret <= 0) return
    if (!byFret.has(fret)) byFret.set(fret, [])
    byFret.get(fret).push(index)
  })
  const barres = []
  for (const [fret, indices] of byFret) {
    if (indices.length < 2) continue
    const sorted = [...indices].sort((a, b) => a - b)
    const contiguous = sorted[sorted.length - 1] - sorted[0] === sorted.length - 1
    if (contiguous) {
      barres.push({ fret, fromString: strings - sorted[sorted.length - 1], toString: strings - sorted[0] })
    }
  }
  return barres
}

/** Dificuldade de 1 a 5 derivada de medidas reais (não subjetiva). */
export function voicingDifficulty(stats) {
  let score = 1
  if (stats.barres.length) score += 1
  if (stats.span >= 3) score += 1
  if (stats.minFret >= 5) score += 1
  if (stats.sounding <= 3 || stats.muted >= 3) score += 1
  if (stats.fingers >= 4) score += 0.5
  return Math.max(1, Math.min(5, Math.round(score)))
}

// ------------------------------------------------------------- geração

/**
 * Gera posições tocáveis para um acorde.
 *
 * Estratégia: escolhe a corda mais grave que vai soar (tem de ter a fundamental,
 * exceto se `allowInversion`), depois escolhe trastes para as cordas acima dentro
 * de uma janela de 4 casas. Só aceita o que passa em `validateVoicing`.
 *
 * @returns {Array} posições ordenadas por dificuldade
 */
export function generateVoicings(rootPc, quality, {
  tuning = 'standard',
  capo = 0,
  maxFret = 12,
  limit = 6,
  allowInversion = false,
} = {}) {
  const tuningNotes = TUNINGS[tuning]?.notes
  if (!tuningNotes) return []
  const formula = CHORD_FORMULAS[quality] ?? CHORD_FORMULAS.major
  const pcs = new Set(formula.intervals.map((i) => ((rootPc + i) % 12 + 12) % 12))
  const root = ((rootPc % 12) + 12) % 12
  const strings = tuningNotes.length
  const openMidi = tuningNotes.map((n) => noteToMidi(n))
  const found = []
  const seen = new Set()

  // trastes possíveis por corda (0..maxFret) que pertencem ao acorde
  const options = openMidi.map((openMidiValue) => {
    const list = []
    for (let fret = 0; fret <= maxFret; fret += 1) {
      const pc = ((openMidiValue + capo + fret) % 12 + 12) % 12
      if (pcs.has(pc)) list.push(fret)
    }
    return list
  })

  for (let base = 0; base <= maxFret; base += 1) {
    const windowLow = Math.max(1, base)
    const windowHigh = windowLow + 3
    // por corda: trastes do acorde dentro da janela, corda solta e corda abafada
    const choices = openMidi.map((_open, stringIndex) => {
      const inWindow = options[stringIndex].filter((f) => f >= windowLow && f <= windowHigh)
      const open = options[stringIndex].includes(0) ? [0] : []
      return [...inWindow, ...open, -1]
    })
    for (const combo of cartesian(choices)) {
      const key = combo.join(',')
      if (seen.has(key)) continue
      seen.add(key)
      // a corda mais grave a soar define o baixo
      const bassIndex = combo.findIndex((f) => Number.isFinite(f) && f > -1)
      if (bassIndex < 0) continue
      const bassPcValue = ((openMidi[bassIndex] + capo + combo[bassIndex]) % 12 + 12) % 12
      if (!allowInversion && bassPcValue !== root) continue
      const check = validateVoicing({ frets: combo }, { rootPc, quality, tuning, capo })
      if (!check.ok) continue
      const stats = check.stats
      found.push({
        frets: combo,
        fingers: fingersFor(combo, stats.barres),
        barres: stats.barres,
        baseFret: Math.max(1, stats.minFret),
        span: stats.span,
        difficulty: voicingDifficulty(stats),
        openStrings: combo.map((f, i) => (f === 0 ? i + 1 : null)).filter(Boolean),
        mutedStrings: combo.map((f, i) => (f === -1 ? i + 1 : null)).filter(Boolean),
        sounding: stats.sounding,
        notes: stats.notes,
        inversion: stats.inversion,
        bassNote: stats.bass,
      })
    }
  }

  if (!found.length && !allowInversion) {
    return generateVoicings(rootPc, quality, { tuning, capo, maxFret, limit, allowInversion: true })
  }

  // diversidade: não devolver 6 vezes a mesma forma deslocada
  const picked = []
  for (const cand of found) {
    const duplicate = picked.some((p) => {
      const shifted = p.frets.map((f) => (f > 0 ? f - p.baseFret : f))
      const candShifted = cand.frets.map((f) => (f > 0 ? f - cand.baseFret : f))
      return shifted.join(',') === candShifted.join(',')
    })
    if (duplicate) continue
    picked.push(cand)
    if (picked.length >= limit) break
  }
  return picked
}

function fingersFor(frets, barres) {
  const fingers = frets.map((fret, index) => {
    if (!Number.isFinite(fret) || fret <= 0) return fret === 0 ? 0 : -1
    const barre = barres.find((b) => b.fret === fret && index + 1 >= b.fromString && index + 1 <= b.toString)
    if (barre) return 1
    return 0 // preenchido abaixo
  })
  const barreFrets = new Set(barres.map((b) => b.fret))
  const remaining = [...new Set(frets.filter((f) => Number.isFinite(f) && f > 0 && !barreFrets.has(f)))].sort((a, b) => a - b)
  const mapping = new Map()
  let next = barres.length ? 2 : 1
  for (const fret of remaining) mapping.set(fret, next++)
  return frets.map((fret, index) => {
    if (!Number.isFinite(fret)) return -1
    if (fret === 0) return 0
    if (fingers[index] === 1) return 1
    return mapping.get(fret) ?? 0
  })
}

function cartesian(lists) {
  if (!lists.length) return [[]]
  const [head, ...rest] = lists
  const tail = cartesian(rest)
  const out = []
  for (const item of head) for (const t of tail) out.push([item, ...t])
  return out
}

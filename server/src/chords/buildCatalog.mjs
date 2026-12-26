// Geração e VALIDAÇÃO do catálogo de acordes.
// Cada posição é convertida em notas reais; se as notas não corresponderem à
// fórmula teórica do acorde, a posição é rejeitada (nunca entra no catálogo).

import {
  CHORD_FORMULAS, CHORD_SUFFIX, pcName, noteIndex, noteToMidi, midiToNote,
  TUNINGS, INTERVAL_SHORT_PT,
} from '../../../shared/music.mjs'

const STANDARD = TUNINGS.standard.notes // E2 A2 D3 G3 B3 E4 (graves → agudas)

const OPEN_SHAPES = [
  // [root, quality, frets (graves→agudas, -1 = abafada), dedos]
  ['C', 'major', [-1, 3, 2, 0, 1, 0], [-1, 3, 2, 0, 1, 0]],
  ['A', 'major', [-1, 0, 2, 2, 2, 0], [-1, 0, 1, 2, 3, 0]],
  ['G', 'major', [3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]],
  ['E', 'major', [0, 2, 2, 1, 0, 0], [0, 2, 3, 1, 0, 0]],
  ['D', 'major', [-1, -1, 0, 2, 3, 2], [-1, -1, 0, 1, 3, 2]],
  ['A', 'minor', [-1, 0, 2, 2, 1, 0], [-1, 0, 2, 3, 1, 0]],
  ['E', 'minor', [0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]],
  ['D', 'minor', [-1, -1, 0, 2, 3, 1], [-1, -1, 0, 2, 3, 1]],
  ['A', 'dom7', [-1, 0, 2, 0, 2, 0], [-1, 0, 2, 0, 3, 0]],
  ['B', 'dom7', [-1, 2, 1, 2, 0, 2], [-1, 2, 1, 3, 0, 4]],
  ['C', 'dom7', [-1, 3, 2, 3, 1, 0], [-1, 3, 2, 4, 1, 0]],
  ['D', 'dom7', [-1, -1, 0, 2, 1, 2], [-1, -1, 0, 2, 1, 3]],
  ['E', 'dom7', [0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]],
  ['G', 'dom7', [3, 2, 0, 0, 0, 1], [3, 2, 0, 0, 0, 1]],
  ['C', 'maj7', [-1, 3, 2, 0, 0, 0], [-1, 3, 2, 0, 0, 0]],
  ['A', 'maj7', [-1, 0, 2, 1, 2, 0], [-1, 0, 2, 1, 3, 0]],
  ['D', 'maj7', [-1, -1, 0, 2, 2, 2], [-1, -1, 0, 1, 1, 1]],
  ['E', 'maj7', [0, 2, 1, 1, 0, 0], [0, 3, 1, 2, 0, 0]],
  ['F', 'maj7', [-1, -1, 3, 2, 1, 0], [-1, -1, 4, 3, 1, 0]],
  ['G', 'maj7', [3, 2, 0, 0, 0, 2], [3, 2, 0, 0, 0, 1]],
  ['A', 'min7', [-1, 0, 2, 0, 1, 0], [-1, 0, 2, 0, 1, 0]],
  ['E', 'min7', [0, 2, 0, 0, 0, 0], [0, 2, 0, 0, 0, 0]],
  ['D', 'min7', [-1, -1, 0, 2, 1, 1], [-1, -1, 0, 3, 1, 2]],
  ['B', 'min7', [-1, 2, 0, 2, 0, 2], [-1, 2, 0, 3, 0, 4]],
  ['C', 'add9', [-1, 3, 2, 0, 3, 0], [-1, 3, 2, 0, 4, 0]],
  ['D', 'sus4', [-1, -1, 0, 2, 3, 3], [-1, -1, 0, 1, 3, 4]],
  ['D', 'sus2', [-1, -1, 0, 2, 3, 0], [-1, -1, 0, 1, 3, 0]],
  ['A', 'sus2', [-1, 0, 2, 2, 0, 0], [-1, 0, 1, 2, 0, 0]],
  ['A', 'sus4', [-1, 0, 2, 2, 3, 0], [-1, 0, 1, 2, 3, 0]],
  ['E', 'sus4', [0, 2, 2, 2, 0, 0], [0, 1, 2, 3, 0, 0]],
  ['E', 'six', [0, 2, 2, 1, 2, 0], [0, 2, 3, 1, 4, 0]],
  ['A', 'six', [-1, 0, 2, 2, 2, 2], [-1, 0, 2, 3, 4, 4]],
  ['E', 'five', [0, 2, 2, -1, -1, -1], [0, 1, 3, -1, -1, -1]],
  ['A', 'five', [-1, 0, 2, 2, -1, -1], [-1, 0, 1, 3, -1, -1]],
  ['D', 'five', [-1, -1, 0, 2, 3, -1], [-1, -1, 0, 1, 3, -1]],
  ['F', 'major', [1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1]],
  ['B', 'minor', [-1, 2, 4, 4, 3, 2], [-1, 1, 3, 4, 2, 1]],
]

// Formas móveis: o deslocamento define a fundamental na corda indicada.
const BARRE_SHAPES = [
  { quality: 'major', rootString: 6, shape: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: [[6, 1]] },
  { quality: 'minor', rootString: 6, shape: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: [[6, 1]] },
  { quality: 'dom7', rootString: 6, shape: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: [[6, 1]] },
  { quality: 'maj7', rootString: 6, shape: [0, 2, 1, 1, 0, 0], fingers: [1, 4, 3, 2, 1, 1], barre: [[6, 1]] },
  { quality: 'min7', rootString: 6, shape: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: [[6, 1]] },
  { quality: 'sus4', rootString: 6, shape: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: [[6, 1]] },
  { quality: 'six', rootString: 6, shape: [0, 2, 2, 1, 2, 0], fingers: [1, 3, 4, 2, 1, 1], barre: [[6, 1]] },
  { quality: 'min6', rootString: 6, shape: [0, 2, 2, 0, 2, 0], fingers: [1, 3, 4, 1, 1, 1], barre: [[6, 1]] },
  { quality: 'dim7', rootString: 6, shape: [0, 1, 2, 0, 2, 0], fingers: [1, 2, 4, 1, 3, 1], barre: [[6, 1]] },
  { quality: 'major', rootString: 5, shape: [-1, 0, 2, 2, 2, 0], fingers: [-1, 1, 2, 3, 4, 1], barre: [[5, 1]] },
  { quality: 'minor', rootString: 5, shape: [-1, 0, 2, 2, 1, 0], fingers: [-1, 1, 2, 3, 1, 1], barre: [[5, 1]] },
  { quality: 'dom7', rootString: 5, shape: [-1, 0, 2, 0, 2, 0], fingers: [-1, 1, 3, 1, 4, 1], barre: [[5, 1]] },
  { quality: 'maj7', rootString: 5, shape: [-1, 0, 2, 1, 2, 0], fingers: [-1, 1, 3, 2, 4, 1], barre: [[5, 1]] },
  { quality: 'min7', rootString: 5, shape: [-1, 0, 2, 0, 1, 0], fingers: [-1, 1, 3, 1, 2, 1], barre: [[5, 1]] },
  { quality: 'sus2', rootString: 5, shape: [-1, 0, 2, 2, 0, 0], fingers: [-1, 1, 3, 4, 1, 1], barre: [[5, 1]] },
  { quality: 'sus4', rootString: 5, shape: [-1, 0, 2, 2, 3, 0], fingers: [-1, 1, 2, 3, 4, 1], barre: [[5, 1]] },
  { quality: 'six', rootString: 5, shape: [-1, 0, 2, 2, 2, 2], fingers: [-1, 1, 2, 3, 3, 3], barre: [[5, 1]] },
  { quality: 'min6', rootString: 5, shape: [-1, 0, 2, 2, 1, 2], fingers: [-1, 1, 3, 4, 2, 1], barre: [[5, 1]] },
  { quality: 'nine', rootString: 6, shape: [0, 2, 0, 1, 0, 2], fingers: [1, 3, 1, 2, 1, 4], barre: [[6, 1]] },
  { quality: 'm7b5', rootString: 5, shape: [-1, 0, 1, 0, 1, -1], fingers: [-1, 1, 2, 1, 3, -1], barre: [[5, 1]] },
  { quality: 'aug', rootString: 5, shape: [-1, 0, 3, 2, 2, 1], fingers: [-1, 1, 4, 3, 2, 1], barre: [[5, 1]] },
  { quality: 'dim', rootString: 5, shape: [-1, 0, 1, 2, 1, -1], fingers: [-1, 1, 2, 4, 3, -1], barre: [[5, 1]] },
  { quality: 'five', rootString: 6, shape: [0, 2, 2, -1, -1, -1], fingers: [1, 3, 4, -1, -1, -1], barre: [] },
  { quality: 'five', rootString: 5, shape: [-1, 0, 2, 2, -1, -1], fingers: [-1, 1, 3, 4, -1, -1], barre: [] },
]

const ESSENTIAL_5TH_OMIT = new Set([7])

function soundingPcs(frets) {
  const pcs = []
  frets.forEach((fret, i) => {
    if (fret < 0) return
    pcs.push((noteToMidi(STANDARD[i]) + fret) % 12)
  })
  return pcs
}

function validate(frets, rootPc, quality) {
  const formula = CHORD_FORMULAS[quality]
  if (!formula) return { ok: false, reason: 'qualidade-desconhecida' }
  const sounding = soundingPcs(frets)
  const expected = new Set(formula.intervals.map((i) => (rootPc + i) % 12))
  const heard = new Set(sounding)
  if (!heard.has(rootPc)) return { ok: false, reason: 'sem-fundamental' }
  for (const pc of heard) if (!expected.has(pc)) return { ok: false, reason: 'nota-fora-da-formula' }
  for (const e of formula.essential) {
    const pc = (rootPc + e) % 12
    if (!heard.has(pc) && !ESSENTIAL_5TH_OMIT.has(e)) return { ok: false, reason: 'falta-intervalo-essencial' }
  }
  const distinct = new Set(heard).size
  const minDistinct = quality === 'five' ? 2 : 3
  if (distinct < minDistinct) return { ok: false, reason: 'vozes-insuficientes' }
  return { ok: true, sounding }
}

function positionFrom(frets, fingers, barres, label, source) {
  const played = frets.filter((f) => f > 0)
  const minFret = played.length ? Math.min(...played) : 0
  const maxFret = played.length ? Math.max(...played) : 0
  const hasOpen = frets.some((f) => f === 0)
  const baseFret = hasOpen || minFret <= 1 ? 1 : minFret
  const notes = frets.map((f, i) => (f < 0 ? null : midiToNote(noteToMidi(STANDARD[i]) + f)))
  const span = maxFret - (hasOpen ? 1 : minFret)
  let difficulty = 1
  if (barres.length) difficulty = baseFret <= 2 ? 2 : 3
  if (span > 3) difficulty = Math.max(difficulty, 4)
  if (frets.filter((f) => f > 2).length >= 4 && !barres.length) difficulty = Math.max(difficulty, 3)
  return {
    frets, fingers, barres, baseFret, notes,
    label, source, span, difficulty,
    mutedStrings: frets.map((f, i) => (f < 0 ? 6 - i : null)).filter(Boolean),
    openStrings: frets.map((f, i) => (f === 0 ? 6 - i : null)).filter(Boolean),
  }
}

export function buildChordCatalog() {
  /** @type {Map<string, any>} */
  const byId = new Map()
  const rejected = []

  const ensure = (rootPc, quality) => {
    const root = pcName(rootPc)
    const id = `${root}${CHORD_SUFFIX[quality] || ''}`
    if (!byId.has(id)) {
      const formula = CHORD_FORMULAS[quality]
      byId.set(id, {
        id,
        name: id,
        root,
        rootPc,
        quality,
        category: categorize(quality),
        family: formula.label,
        notes: formula.intervals.map((i) => pcName(rootPc + i)),
        intervals: formula.intervals.map((i) => INTERVAL_SHORT_PT[i] ?? String(i)),
        construction: `${formula.construction}. Intervalos: ${formula.intervals.map((i) => INTERVAL_SHORT_PT[i]).join(' – ')}.`,
        difficulty: 1,
        positions: [],
      })
    }
    return byId.get(id)
  }

  const pushPosition = (rootPc, quality, pos) => {
    const chord = ensure(rootPc, quality)
    const key = pos.frets.join(',')
    if (chord.positions.some((p) => p.frets.join(',') === key)) return
    chord.positions.push(pos)
  }

  for (const [root, quality, frets, fingers] of OPEN_SHAPES) {
    const rootPc = noteIndex(root)
    const check = validate(frets, rootPc, quality)
    if (!check.ok) { rejected.push({ root, quality, frets, reason: check.reason }); continue }
    const barres = []
    // detecta barra: mesmo dedo 1 em ≥2 cordas com a mesma casa
    const fret1 = frets.map((f, i) => (fingers[i] === 1 && f > 0 ? f : null)).filter(Boolean)
    if (fret1.length >= 2 && new Set(fret1).size === 1) {
      const fret = fret1[0]
      const idx = frets.map((f, i) => (f === fret && fingers[i] === 1 ? i : -1)).filter((i) => i >= 0)
      barres.push({ fret, fromString: 6 - idx[0], toString: 6 - idx[idx.length - 1] })
    }
    pushPosition(rootPc, quality, positionFrom(frets, fingers, barres,
      fret1.length >= 2 ? 'Posição com pestana' : 'Posição aberta', 'open'))
  }

  for (const def of BARRE_SHAPES) {
    for (let n = 1; n <= 12; n++) {
      const frets = def.shape.map((f) => (f < 0 ? -1 : f + n))
      const rootPc = (noteToMidi(STANDARD[6 - def.rootString]) + n) % 12
      const check = validate(frets, rootPc, def.quality)
      if (!check.ok) { rejected.push({ root: pcName(rootPc), quality: def.quality, frets, reason: check.reason }); continue }
      const fingers = def.fingers.map((f) => (f < 0 ? -1 : f))
      const idxs = frets.map((f, i) => (f === n ? i : -1)).filter((i) => i >= 0)
      const barres = idxs.length >= 2
        ? [{ fret: n, fromString: 6 - Math.min(...idxs), toString: 6 - Math.max(...idxs) }]
        : []
      pushPosition(rootPc, def.quality, positionFrom(frets, fingers, barres,
        n === 1 ? 'Pestana na 1ª casa' : `Pestana na ${n}ª casa`, 'movable'))
    }
  }

  // dificuldade global do acorde = a posição mais fácil
  for (const chord of byId.values()) {
    chord.positions.sort((a, b) => a.difficulty - b.difficulty || a.baseFret - b.baseFret)
    chord.difficulty = chord.positions[0]?.difficulty ?? 3
  }

  return { chords: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)), rejected }
}

function categorize(quality) {
  if (['major', 'minor'].includes(quality)) return 'Tríades'
  if (['dom7', 'maj7', 'min7', 'minmaj7', 'm7b5', 'dim7'].includes(quality)) return 'Sétimas'
  if (['sus2', 'sus4'].includes(quality)) return 'Suspensos'
  if (['dim', 'aug'].includes(quality)) return 'Aumentados e diminutos'
  if (['nine', 'maj9', 'min9', 'add9'].includes(quality)) return 'Extensões'
  if (['six', 'min6'].includes(quality)) return 'Sextas'
  if (quality === 'five') return 'Power chords'
  return 'Outros'
}

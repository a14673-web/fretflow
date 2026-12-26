// Posições de guitarra para os acordes estimados.
//
// Distinção importante: o motor ESTIMA o acorde, não a posição tocada na
// gravação. As posições aqui vêm do catálogo do FretFlow (trastes, dedos,
// pestanas verificados) e são escolhidas por dificuldade e por facilidade de
// transição a partir do acorde anterior.

import { adminPool } from '../../db.js'

const SUFFIX_TO_QUALITY = {
  '': 'major',
  maj: 'major',
  m: 'minor',
  min: 'minor',
  '7': 'dom7',
  maj7: 'maj7',
  m7: 'min7',
  dim: 'dim',
  sus4: 'sus4',
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

// O catálogo guarda sustenidos; bemóis e equivalências são convertidos e
// o resultado diz que houve equivalência (não se inventa uma posição nova).
const ENHARMONIC = { Bb: 'A#', Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Cb: 'B', Fb: 'E' }

/** 'A#m7' → {root:'A#', quality:'min7', writtenRoot:'A#'}; null se não for reconhecido. */
export function parseChordName(name) {
  const raw = String(name ?? '').trim()
  const m = /^([A-G](?:#|b)?)(maj7|m7|m|7|dim|sus4|sus2|aug)?$/.exec(raw)
  if (!m) return null
  const written = m[1]
  const root = ENHARMONIC[written] ?? written
  const quality = SUFFIX_TO_QUALITY[m[2] ?? '']
  if (!quality) return null
  return { root, writtenRoot: written, quality }
}

export function transposeRoot(root, semitones) {
  const i = NOTE_NAMES.indexOf(root)
  if (i < 0) return null
  return NOTE_NAMES[(((i + semitones) % 12) + 12) % 12]
}

/** Distância de mudança entre duas posições: movimento de dedos + trastes. */
function transitionCost(from, to, strings = 6) {
  if (!from) return 0
  let cost = 0
  for (let s = 0; s < strings; s += 1) {
    const a = from.frets[s] ?? -1
    const b = to.frets[s] ?? -1
    if (a === -1 && b === -1) continue
    if (a === -1 || b === -1) cost += 1.5
    else cost += Math.abs(a - b) * 0.35
  }
  cost += Math.abs((from.baseFret ?? 1) - (to.baseFret ?? 1)) * 0.3
  return Math.round(cost * 100) / 100
}

async function loadChord(root, quality) {
  const { rows } = await adminPool.query(
    `SELECT id, name, root, quality, difficulty, notes, positions
       FROM chords WHERE root = $1 AND quality = $2 LIMIT 1`,
    [root, quality],
  )
  return rows[0] ?? null
}

/**
 * Posições para uma sequência de acordes.
 * @param {string[]} names acordes na ordem em que aparecem
 * @param {{capo?:number, tuning?:string[]}} opts
 */
export async function fingeringsFor(names, { capo = 0, tuning = 'standard' } = {}) {
  const unique = [...new Set(names.filter((n) => n && n !== 'N'))].slice(0, 24)
  const result = { chords: [], capo, tuning, notes: [] }
  if (capo > 0) {
    result.notes.push(`Com capotraste na ${capo}ª casa, as formas abaixo tocam o acorde ${capo} semitons abaixo do que se ouve.`)
  }
  if (tuning !== 'standard') {
    result.notes.push('As posições do catálogo estão em afinação padrão (E-A-D-G-B-E). Afinações alternativas não estão cobertas.')
  }

  let previous = null
  for (const name of unique) {
    const parsed = parseChordName(name)
    if (!parsed) {
      result.chords.push({ chord: name, positions: [], available: false, reason: 'Acorde não reconhecido pelo catálogo.' })
      continue
    }
    // com capotraste, a forma a tocar está capo semitons abaixo do som real
    const shapeRoot = capo > 0 ? transposeRoot(parsed.root, -capo) : parsed.root
    const row = await loadChord(shapeRoot, parsed.quality)
    if (!row) {
      result.chords.push({
        chord: name, available: false, positions: [],
        reason: 'Sem posições verificadas no catálogo para este acorde.',
        shapeRoot,
      })
      continue
    }
    const positions = (row.positions ?? []).map((p) => ({
      label: p.label,
      frets: p.frets,
      fingers: p.fingers,
      barres: p.barres ?? [],
      baseFret: p.baseFret ?? 1,
      difficulty: p.difficulty ?? row.difficulty ?? 3,
      openStrings: p.openStrings ?? [],
      mutedStrings: p.mutedStrings ?? [],
      span: p.span ?? null,
      source: p.source ?? 'catalog',
    }))
    const ranked = positions
      .map((p) => ({
        ...p,
        transitionCost: previous ? transitionCost(previous, p) : null,
        easeScore: Math.round(
          (100 - (p.difficulty ?? 3) * 12 - (previous ? transitionCost(previous, p) * 4 : 0) - Math.max(0, (p.baseFret ?? 1) - 5) * 3) * 10,
        ) / 10,
      }))
      .sort((a, b) => b.easeScore - a.easeScore)
    const shapeName = `${row.name}`
    const notes = []
    if (parsed.writtenRoot !== parsed.root) {
      notes.push(`${parsed.writtenRoot} = ${parsed.root} (o catálogo guarda sustenidos).`)
    }
    if (capo > 0 && shapeName !== name) {
      notes.push(`Com capotraste na ${capo}ª casa, toca a forma de ${shapeName} para soar ${name}.`)
    }
    result.chords.push({
      chord: name,
      available: true,
      shape: shapeName,
      note: notes.length ? notes.join(' ') : null,
      catalogueId: row.id,
      catalogueNotes: row.notes ?? [],
      positions: ranked.map((p, i) => ({
        ...p,
        rank: i + 1,
        reason: i === 0
          ? 'mais fácil de montar' + (p.transitionCost != null ? ' e de mudar do acorde anterior' : '')
          : p.transitionCost != null
            ? `alternativa com dificuldade ${p.difficulty}/5, transição ${p.transitionCost}`
            : `alternativa com dificuldade ${p.difficulty}/5`,
      })),
    })
    previous = ranked[0] ?? null
  }
  result.notes.push('A posição sugerida é uma escolha do FretFlow para praticar — não é a posição tocada na gravação analisada.')
  return result
}

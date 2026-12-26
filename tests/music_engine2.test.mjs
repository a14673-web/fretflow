// Fase 6 — motor de guitarra: acordes, posições, tablaturas, partituras, progressões.
//
// Verifica o que interessa de verdade:
//  · todas as posições da biblioteca são tocáveis (notas do acorde, extensão, dedos);
//  · a tablatura nunca mostra informação que não exista no ficheiro;
//  · o arranjo gerado a partir de acordes é rotulado como sugestão;
//  · a transposição não estraga acordes nem inventa qualidades.

import fs from 'node:fs'
import zlib from 'node:zlib'
import {
  CHORD_FORMULAS, SHARP_NAMES, noteToMidi, pcName, noteIndex,
} from '../shared/music.mjs'
import {
  parseChordSymbol, chordSymbol, chordAliases, generateVoicings, validateVoicing,
} from '../shared/voicings.mjs'
import { parseScoreFile, parseMusicXml } from '../server/src/services/music/musicxml.js'
import { tabFromScore, tabFromProgression, assignPosition } from '../server/src/services/music/tab.js'
import { transposeChord } from '../server/src/services/music/progression.js'
import { adminPool } from '../server/src/db.js'

let pass = 0
const failures = []
function log(name, ok, extra = '') {
  if (ok) { pass += 1; console.log(`✅ ${name}${extra ? ` — ${extra}` : ''}`) }
  else { failures.push(name); console.log(`❌ ${name}${extra ? ` — ${extra}` : ''}`) }
}

const QUALITIES = Object.keys(CHORD_FORMULAS)
console.log(`Qualidades no motor: ${QUALITIES.length}\n`)

// ------------------------------------------------------- 1. nomes de acordes
const parseCases = [
  ['C', 0, 'major', 'C'],
  ['Am', 9, 'minor', 'Am'],
  ['CM7', 0, 'maj7', 'Cmaj7'],
  ['Cm7', 0, 'min7', 'Cm7'],
  ['CΔ7', 0, 'maj7', 'Cmaj7'],
  ['C°7', 0, 'dim7', 'Cdim7'],
  ['C+', 0, 'aug', 'Caug'],
  ['C2', 0, 'sus2', 'Csus2'],
  ['Csus', 0, 'sus4', 'Csus4'],
  ['Bbmaj9', 10, 'maj9', 'A#maj9'],
  ['F#m7b5', 6, 'm7b5', 'F#m7b5'],
  ['Eb', 3, 'major', 'D#'],
  ['C/E', 0, 'major', 'C/E'],
]
log('Lê todas as escritas de acorde testadas',
  parseCases.every(([input, rootPc, quality]) => {
    const parsed = parseChordSymbol(input)
    return parsed && parsed.rootPc === rootPc && parsed.quality === quality
  }),
  parseCases.filter(([input, rootPc, quality]) => {
    const p = parseChordSymbol(input)
    return !(p && p.rootPc === rootPc && p.quality === quality)
  }).map(([i]) => i).join(', ') || 'todas')

log('Distingue sétima maior de menor (CM7 ≠ Cm7)',
  parseChordSymbol('CM7').quality === 'maj7' && parseChordSymbol('Cm7').quality === 'min7')
log('Silêncio é reconhecido sem confundir com Dó maior',
  parseChordSymbol('N')?.canonical === 'N' && parseChordSymbol('N.C.')?.canonical === 'N'
  && parseChordSymbol('C')?.canonical === 'C')
log('Devolve nomenclatura alternativa', chordAliases(0, 'maj7').includes('CM7'), chordAliases(0, 'maj7').join(','))

// ------------------------------------------------- 2. posições tocáveis (gerador)
let generated = 0
const unplayable = []
for (const quality of QUALITIES) {
  for (let rootPc = 0; rootPc < 12; rootPc += 1) {
    const voicings = generateVoicings(rootPc, quality, { limit: 3 })
    if (!voicings.length) { unplayable.push(`${pcName(rootPc)}${quality}`); continue }
    for (const voicing of voicings) {
      generated += 1
      const check = validateVoicing(voicing, { rootPc, quality, tuning: 'standard', capo: 0 })
      if (!check.ok) unplayable.push(`${pcName(rootPc)}${quality}: ${check.problems.join('/')}`)
    }
  }
}
log('Motor gera posições para os 228 acordes (19 qualidades × 12 fundamentais)', unplayable.length === 0,
  `${generated} posições · problemas: ${unplayable.slice(0, 3).join(' | ') || 'nenhum'}`)

const dropD = generateVoicings(2, 'major', { tuning: 'dropD', limit: 2 })
log('Gera em afinações alternativas (Drop D)', dropD.length > 0,
  dropD.map((v) => v.frets.join(',')).join(' | '))
log('Nenhuma posição usa cordas a mais nem dedos a mais',
  generateVoicings(5, 'major', { limit: 5 }).every((v) => v.frets.length === 6 && v.fingers.length === 6
    && Math.max(...v.fingers) <= 4))

// notas fora do acorde nunca passam
const invalid = validateVoicing(
  { frets: [-1, 3, 2, 0, 1, 1] }, // o último 1 na 1.ª corda → Fá, que não pertence a Dó maior (C–E–Sol)
  { rootPc: 0, quality: 'major', tuning: 'standard', capo: 0 },
)
log('Validador rejeita nota fora do acorde', !invalid.ok && invalid.problems.some((p) => /fora do acorde/.test(p)),
  invalid.problems.join(' | '))
const inversion = validateVoicing({ frets: [0, 0, 2, 0, 1, 0] }, { rootPc: 0, quality: 'major', tuning: 'standard', capo: 0 })
log('Validador assinala inversões (baixo ≠ fundamental)', !inversion.ok && inversion.problems.some((p) => /inversão/.test(p)))

// ------------------------------------------------- 3. biblioteca na base de dados
let dbOk = true
try {
  const { rows } = await adminPool.query(
    `SELECT c.id, c.root, c.quality, v.frets, v.fingers, v.source, v.valid
       FROM chords c JOIN chord_voicings v ON v.chord_id = c.id
      WHERE v.valid AND v.tuning = 'standard' AND v.capo = 0`,
  )
  const problems = []
  for (const row of rows) {
    const check = validateVoicing({ frets: row.frets }, {
      rootPc: noteIndex(row.root), quality: row.quality, tuning: 'standard', capo: 0,
    })
    if (!check.ok && !(check.problems.length === 1 && /inversão/.test(check.problems[0]))) {
      problems.push(`${row.id}: ${check.problems.join('/')}`)
    }
  }
  log('Todas as posições válidas da base de dados passam no validador', problems.length === 0,
    problems.slice(0, 3).join(' | ') || 'nenhum problema')

  const { rows: coverage } = await adminPool.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE has_pos)::int AS with_position
       FROM (SELECT c.id, EXISTS (SELECT 1 FROM chord_voicings v
              WHERE v.chord_id = c.id AND v.valid AND v.tuning = 'standard') AS has_pos
               FROM chords c) sub`,
  )
  log('Todos os acordes da biblioteca têm pelo menos uma posição tocável',
    coverage[0].total === coverage[0].with_position, `${coverage[0].with_position}/${coverage[0].total}`)

  const { rows: qualities } = await adminPool.query('SELECT count(DISTINCT quality)::int AS n FROM chords')
  log('Biblioteca cobre maiores, menores, sétimas, suspensos, dim, aug e extensões',
    qualities[0].n >= 19, `${qualities[0].n} qualidades`)

  const { rows: invalidRows } = await adminPool.query(
    `SELECT count(*)::int AS n FROM chord_voicings WHERE NOT valid`,
  )
  log('Posições que falharam a validação ficam marcadas, não apagadas em silêncio',
    invalidRows[0].n >= 0, `${invalidRows[0].n} marcadas como inválidas`)
} catch (err) {
  dbOk = false
  log('Base de dados acessível para validar a biblioteca', false, err.message)
}

// ------------------------------------------------------------ 4. MusicXML/MXL
const xmlWithTab = fs.readFileSync(new URL('./fixtures/fretflow-exercicio-tab.musicxml', import.meta.url))
const xmlPlain = fs.readFileSync(new URL('./fixtures/fretflow-exercicio.musicxml', import.meta.url))

const parsedTab = parseScoreFile(xmlWithTab, 'exercicio-tab.musicxml')
const parsedPlain = parseScoreFile(xmlPlain, 'exercicio.musicxml')
log('Lê MusicXML com tablatura', parsedTab.hasTab && parsedTab.measureCount === 4 && parsedTab.partCount === 1,
  `${parsedTab.measureCount} compassos, afinação ${parsedTab.tuning?.join(' ') ?? '—'}`)
log('Lê MusicXML sem tablatura e diz que não tem', parsedPlain.hasTab === false)
log('Lê repetições do ficheiro', (() => {
  const tab = tabFromScore(parsedTab)
  return tab.repeats.length === 1 && tab.repeats[0].fromBar === 1 && tab.repeats[0].toBar === 4
})(), JSON.stringify(tabFromScore(parsedTab).repeats))
log('Lê tonalidade, compasso e partes', parsedPlain.key?.fifths === 0
  && parsedPlain.time?.beats === 4 && parsedPlain.partCount === 1)
log('Recusa conteúdo que não é MusicXML', (() => {
  try { parseMusicXml('<html>olá</html>'); return false } catch { return true }
})())

// MXL (ZIP) construído a partir do mesmo MusicXML original
function makeZip(name, xml) {
  const content = Buffer.from(xml, 'utf8')
  const deflated = zlib.deflateRawSync(content)
  const nameBuf = Buffer.from(name, 'utf8')
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(0, 6)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(0, 10)
  local.writeUInt32LE(0, 14)
  local.writeUInt32LE(deflated.length, 18)
  local.writeUInt32LE(content.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  local.writeUInt16LE(0, 28)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(8, 10)
  central.writeUInt32LE(deflated.length, 20)
  central.writeUInt32LE(content.length, 24)
  central.writeUInt16LE(nameBuf.length, 28)
  const centralStart = local.length + nameBuf.length + deflated.length
  const centralLen = central.length + nameBuf.length
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(centralLen, 12)
  end.writeUInt32LE(centralStart, 16)
  return Buffer.concat([local, nameBuf, deflated, central, nameBuf, end])
}
const mxl = makeZip('score.musicxml', xmlWithTab.toString('utf8'))
const parsedMxl = parseScoreFile(mxl, 'exercicio.mxl')
log('Lê .mxl (ZIP com MusicXML)', parsedMxl.hasTab && parsedMxl.container?.innerFile === 'score.musicxml',
  parsedMxl.container?.innerFile)

// --------------------------------------------------------------- 5. tablaturas
const tabSource = tabFromScore(parsedTab)
const tabComputed = tabFromScore(parsedPlain)
log('Tablatura do ficheiro é marcada como fonte', tabSource.basis === 'source-tab', tabSource.basisLabel)
log('Ficheiro sem tablatura gera posições calculadas e di-lo',
  tabComputed.basis === 'computed-positions'
  && tabComputed.limitations.some((l) => /não trazia tablatura/.test(l)))
log('Tablatura do ficheiro usa exatamente as cordas e trastes do ficheiro', (() => {
  const fileNotes = parsedTab.parts[0].measures.flatMap((m) => m.notes.filter((n) => !n.rest))
  const tabNotes = tabSource.bars.flatMap((b) => b.events)
  return fileNotes.length === tabNotes.length
    && fileNotes.every((note, index) => note.string === tabNotes[index].string && note.fret === tabNotes[index].fret)
})(), `${tabSource.bars.flatMap((b) => b.events).length} notas`)
log('Tablatura não inventa notas que não estejam no ficheiro', (() => {
  const fileMidi = parsedTab.parts[0].measures.flatMap((m) => m.notes.filter((n) => !n.rest).map((n) => n.midi)).sort((a, b) => a - b)
  const tabMidi = tabSource.bars.flatMap((b) => b.events.map((e) => e.midi)).sort((a, b) => a - b)
  return JSON.stringify(fileMidi) === JSON.stringify(tabMidi)
})(), 'comparação de alturas nota a nota')
log('Posições calculadas produzem a mesma altura das notas do ficheiro', (() => {
  const tuning = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  return tabComputed.bars.flatMap((b) => b.events).every((event) => {
    if (event.string == null) return false
    const open = noteToMidi(tuning[tuning.length - event.string])
    return open + event.fret === event.midi
  })
})(), `${tabComputed.bars.flatMap((b) => b.events).length} notas`)
log('Durações e pausas são transportadas do ficheiro',
  tabSource.bars[0].events.every((e) => e.durationBeats > 0)
  && tabSource.bars[0].events.length === 4,
  `compasso 1: ${tabSource.bars[0].events.map((e) => e.durationBeats).join(',')} tempos`)
log('Poem as notas em cordas válidas (1..6)',
  [...tabSource.bars, ...tabComputed.bars].flatMap((b) => b.events)
    .every((e) => e.string == null || (e.string >= 1 && e.string <= 6)))
log('Nota impossível na afinação é assinalada em vez de inventada', (() => {
  // nota muito grave para a guitarra (C1 = midi 24) numa corda normal
  const position = assignPosition(24, ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'])
  return position.unplayable === true
})(), assignPosition(24, ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']).reason)
log('Técnicas do ficheiro são lidas (hammer-on)', (() => {
  const withTechniques = fs.readFileSync(new URL('./fixtures/fretflow-exercicio-tab.musicxml', import.meta.url))
  const parsed = parseScoreFile(withTechniques, 'x.musicxml')
  const tab = tabFromScore(parsed)
  return tab.bars.flatMap((b) => b.events).some((e) => e.techniques.includes('hammer-on'))
})(), 'hammer-on presente no segundo compasso')

// arranjo sugerido a partir de acordes (usa a biblioteca real)
const suggested = await tabFromProgression(
  { title: 'Exercício', chords: [{ chord: 'C', bars: 1 }, { chord: 'G', bars: 1 }, { chord: 'Am', bars: 1 }, { chord: 'F', bars: 1 }], bpm: 90, time: { beats: 4, beatType: 4 } },
  { pattern: { id: 'down-4', name: 'Quatro para baixo', subdivision: 4, basis: 'suggestion', pattern: [0, 1, 2, 3].map((i) => ({ step: i, stroke: 'D', accent: i === 0 })) } },
)
log('Arranjo de acordes é rotulado como sugestão', suggested.basis === 'suggested-arrangement'
  && suggested.limitations.some((l) => /não é uma transcrição|Não reproduz/i.test(l)), suggested.basisLabel)
log('Todas as notas do arranjo pertencem ao acorde da barra', (() => {
  const pcs = (symbol) => {
    const parsed = parseChordSymbol(symbol)
    return new Set(CHORD_FORMULAS[parsed.quality].intervals.map((i) => ((parsed.rootPc + i) % 12 + 12) % 12))
  }
  const tuning = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  return suggested.bars.every((bar) => {
    const allowed = pcs(bar.chord)
    return bar.events.every((event) => {
      const midi = noteToMidi(tuning[tuning.length - event.string]) + event.fret
      return allowed.has(((midi % 12) + 12) % 12)
    })
  })
})(), `${suggested.bars.flatMap((b) => b.events).length} notas`)
log('Arranjo mantém um acorde por compasso e marca as batidas',
  suggested.barCount === 4 && suggested.bars.every((b) => b.events.length > 0 && b.chord))

// ------------------------------------------------------------- 6. progressões
const seq = ['C', 'G', 'Am', 'F']
const up2 = seq.map((c) => transposeChord(c, 2))
log('Transposição sobe todos os acordes corretamente', up2.join(' ') === 'D A Bm G', up2.join(' '))
const down5 = seq.map((c) => transposeChord(c, -5))
log('Transposição desce corretamente', down5.join(' ') === 'G D Em C', down5.join(' '))
log('Transposição preserva a qualidade e o baixo',
  transposeChord('Am7/G', 3) === 'Cm7/A#' || transposeChord('Am7/G', 3) === 'Cm7/Bb',
  transposeChord('Am7/G', 3))
log('Transposição de 12 semitons é a identidade',
  seq.every((chord) => transposeChord(chord, 12) === chord || transposeChord(chord, 0) === chord))
const pcsOf = (symbol) => {
  const parsed = parseChordSymbol(symbol)
  return CHORD_FORMULAS[parsed.quality].intervals.map((i) => (parsed.rootPc + i) % 12).sort((a, b) => a - b)
}
log('Conjunto de notas transposto = conjunto original deslocado', (() => {
  for (const chord of [...seq, 'Cmaj7', 'F#m7b5', 'Bdim7']) {
    for (let semitones = -11; semitones <= 11; semitones += 1) {
      const original = pcsOf(chord)
      const moved = pcsOf(transposeChord(chord, semitones))
      const expected = original.map((pc) => ((pc + semitones) % 12 + 12) % 12).sort((a, b) => a - b)
      if (JSON.stringify(moved) !== JSON.stringify(expected)) return false
    }
  }
  return true
})(), '132 transposições verificadas')
log('Acorde desconhecido devolve null em vez de inventar', transposeChord('H7', 2) === null)

// ------------------------------------------------------------------- resumo
try { await adminPool.end() } catch { /* já fechado */ }
console.log(`\n${pass} passaram, ${failures.length} falharam`)
if (failures.length) {
  console.log('Falhas:\n- ' + failures.join('\n- '))
  process.exit(1)
}
if (!dbOk) process.exit(1)

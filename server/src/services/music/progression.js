// FretFlow :: progressões harmónicas prontas a mostrar e a tocar.
//
// Uma progressão é uma lista de passos com tempo (quando existe), secção e
// acorde — mais a informação de *onde veio*: acordes escritos pelo utilizador,
// acordes de uma fonte com licença, ou acordes estimados por análise de áudio.
// A transposição é recalculada, nunca é um deslocamento cego de texto.

import { q } from '../../db.js'
import { pcName, noteIndex } from '../../../../shared/music.mjs'
import { chordSymbol, chordAliases, parseChordSymbol } from '../../../../shared/voicings.mjs'
import { voicingsForSequence } from './library.js'

export const PROGRESSION_ENGINE = 'fretflow-progression-1'

/** Transpõe um símbolo individual mantendo a qualidade e o baixo. */
export function transposeChord(symbol, semitones, { preferFlats = false } = {}) {
  const parsed = parseChordSymbol(symbol)
  if (!parsed) return null
  if (parsed.rootPc == null) return 'N'
  const rootPc = ((parsed.rootPc + semitones) % 12 + 12) % 12
  const bassPc = parsed.bassPc == null ? null : ((parsed.bassPc + semitones) % 12 + 12) % 12
  return chordSymbol(rootPc, parsed.quality, { preferFlats, bassPc })
}

function chordTokens(text) {
  return String(text ?? '')
    .split(/[\s|,;]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => parseChordSymbol(token) != null)
}

function keyAfterTranspose(keyName, semitones) {
  if (!keyName) return null
  const m = /^([A-G][#b]?)\s*(major|minor|maior|menor)?/i.exec(keyName.trim())
  if (!m) return null
  const pc = noteIndex(m[1])
  if (pc < 0) return null
  const mode = /minor|menor/i.test(m[2] ?? '') ? 'minor' : 'major'
  return `${pcName(pc + semitones)} ${mode}`
}

/** Constrói a lista de passos a partir de uma sequência simples de acordes. */
function stepsFromSequence(tokens, { barsPerChord = 1, time, bpm }) {
  const steps = []
  tokens.forEach((chord, index) => {
    const bars = Array.isArray(barsPerChord) ? barsPerChord[index] ?? 1 : barsPerChord
    const startBeat = index * (time.beats * bars)
    steps.push({
      index,
      bar: index * bars + 1,
      startBeats: startBeat,
      durationBars: bars,
      startSec: bpm ? (startBeat * 60) / bpm : null,
      endSec: bpm ? ((startBeat + time.beats * bars) * 60) / bpm : null,
      chord,
      timing: 'inferred',
    })
  })
  return steps
}

function sectionsFromNames(names, totalBars) {
  if (!names.length) return []
  const per = Math.max(1, Math.ceil(totalBars / names.length))
  return names.map((name, index) => ({
    name: typeof name === 'string' ? name : name.name,
    fromBar: index * per + 1,
    toBar: Math.min(totalBars, (index + 1) * per),
    basis: 'approximate',
  }))
}

async function finishProgression(base, { transpose = 0, tuning = 'standard', capo = 0, preferFlats = null }) {
  const flats = preferFlats ?? (base.key ? /b/.test(base.key) : false)
  const chords = [...new Set(base.steps.map((s) => s.chord))]
  const positions = await voicingsForSequence(
    chords.map((c) => transposeChord(c, transpose, { preferFlats: flats }) ?? c),
    { tuning, capo, perChord: 3 },
  )
  const steps = base.steps.map((step) => {
    const display = transposeChord(step.chord, transpose, { preferFlats: flats }) ?? step.chord
    const info = positions[display] ?? null
    return {
      ...step,
      displayChord: display,
      originalChord: step.chord,
      notation: {
        canonical: display,
        aliases: (() => {
          const parsed = parseChordSymbol(display)
          return parsed && parsed.rootPc != null ? chordAliases(parsed.rootPc, parsed.quality, { preferFlats: flats }) : []
        })(),
      },
      voicing: info?.positions?.[0] ?? null,
      alternatives: info?.positions ?? [],
      available: Boolean(info && info.positions.length),
    }
  })
  return {
    engine: PROGRESSION_ENGINE,
    title: base.title,
    artist: base.artist ?? null,
    source: base.source,
    basis: base.basis,
    basisLabel: base.basisLabel,
    timing: base.timing,
    timingLabel: base.timing === 'measured'
      ? 'Tempos medidos na análise de áudio (estimativa)'
      : base.timing === 'inferred'
        ? 'Um acorde por compasso, atribuído pelo FretFlow — a gravação pode mudar mais depressa ou mais devagar'
        : 'Sem tempos definidos',
    key: base.key ?? null,
    displayKey: base.key ? keyAfterTranspose(base.key, transpose) : null,
    transpose,
    tuning,
    capo: Number(capo) || 0,
    bpm: base.bpm ?? null,
    time: base.time,
    sections: base.sections ?? [],
    sectionsBasis: base.sectionsBasis ?? null,
    steps,
    chords: chords.map((c) => ({
      original: c,
      display: transposeChord(c, transpose, { preferFlats: flats }) ?? c,
      voicing: positions[transposeChord(c, transpose, { preferFlats: flats }) ?? c]?.positions?.[0] ?? null,
      available: Boolean(positions[transposeChord(c, transpose, { preferFlats: flats }) ?? c]?.positions?.length),
    })),
    limitations: base.limitations ?? [],
  }
}

/** Progressão a partir de uma música da biblioteca do utilizador. */
export async function progressionFromSong(userId, songId, opts = {}) {
  const { rows } = await q(userId, 'SELECT * FROM songs WHERE id = $1 AND user_id = $2', [songId, userId])
  const song = rows[0]
  if (!song) return null
  const { rows: sections } = await q(userId,
    'SELECT name, position, tempo_bpm, tabs FROM song_sections WHERE song_id = $1 ORDER BY position', [songId])

  const tokens = chordTokens(song.progression).length
    ? chordTokens(song.progression)
    : (song.chords ?? []).slice(0, 64)
  const time = { beats: 4, beatType: 4 }
  const bpm = song.bpm ?? sections.find((s) => s.tempo_bpm)?.tempo_bpm ?? null
  const steps = stepsFromSequence(tokens, { barsPerChord: 1, time, bpm })
  const limitations = []
  if (!chordTokens(song.progression).length && tokens.length) {
    limitations.push('A música tem acordes listados mas não uma progressão escrita: a ordem é a da lista guardada.')
  }
  if (!bpm) limitations.push('Sem andamento guardado: os tempos em segundos não podem ser calculados.')
  if (!tokens.length) limitations.push('Esta música ainda não tem acordes.')

  return finishProgression({
    title: song.title,
    artist: song.artist,
    source: { kind: 'song', id: song.id, label: 'Música da tua biblioteca' },
    basis: 'user-entered',
    basisLabel: 'Acordes escritos por ti na biblioteca',
    timing: 'inferred',
    key: song.song_key,
    bpm,
    time,
    steps,
    sections: sectionsFromNames(sections.map((s) => s.name), tokens.length),
    sectionsBasis: sections.length ? 'approximate' : null,
    limitations,
  }, opts)
}

/** Progressão a partir de uma análise de áudio (com tempos medidos). */
export async function progressionFromAnalysis(userId, jobId, opts = {}) {
  const { rows } = await q(userId,
    `SELECT j.*, r.* FROM analysis_jobs j JOIN analysis_results r ON r.job_id = j.id
      WHERE j.id = $1 AND j.user_id = $2`, [jobId, userId])
  const row = rows[0]
  if (!row) return null
  const chords = Array.isArray(row.chords) ? row.chords : []
  const sections = Array.isArray(row.sections) ? row.sections : []
  const time = (() => {
    const meter = row.tempo_map?.meter
    const beats = meter?.beatsPerBar ?? 4
    return { beats, beatType: 4 }
  })()
  const steps = chords
    .filter((c) => c && c.chord)
    .map((c, index) => ({
      index,
      bar: null,
      startBeats: null,
      durationBars: null,
      startSec: Number(c.start) || 0,
      endSec: Number(c.end) || 0,
      chord: c.chord === 'N' ? 'N' : c.chord,
      confidence: c.confidence ?? null,
      timing: 'measured',
    }))
  const limitations = [
    'Acordes estimados por análise automática: não substituem uma fonte verificada.',
  ]
  if (row.reviewed) limitations.push('Esta análise foi revista por ti; a estimativa original continua guardada ao lado.')

  return finishProgression({
    title: row.audio_meta?.filename ?? 'Análise de áudio',
    artist: null,
    source: { kind: 'analysis', id: row.id, label: 'Análise de áudio (estimativa)', jobId: row.job_id ?? row.id },
    basis: row.basis ?? 'estimated-analysis',
    basisLabel: row.basis === 'user-reviewed' ? 'Revista por ti' : 'Estimada por análise automática',
    timing: 'measured',
    key: row.key_name,
    bpm: row.bpm != null ? Number(row.bpm) : null,
    time,
    steps,
    sections: sections.map((s) => ({
      name: s.name ?? s.label ?? 'Secção', fromBar: null, toBar: null,
      fromSec: s.start ?? null, toSec: s.end ?? null,
      basis: 'measured-estimate',
    })),
    sectionsBasis: sections.length ? 'measured-estimate' : null,
    limitations,
  }, opts)
}

/** Compatibilidade com a tablatura sugerida: acordes + compassos. */
export function progressionToChordBars(progression) {
  return (progression.steps ?? [])
    .filter((step) => step.chord && step.chord !== 'N')
    .map((step) => ({ chord: step.displayChord ?? step.chord, bars: step.durationBars ?? 1 }))
}

// Tipos e chamadas do motor musical (fase 6), partilhados pelas páginas.
import { getCsrf } from './api'

export type Voicing = {
  id?: string
  label?: string | null
  frets: number[]
  fingers: number[]
  barres: { fret: number; fromString: number; toString: number }[]
  baseFret: number
  span?: number | null
  difficulty?: number | null
  openStrings?: number[]
  mutedStrings?: number[]
  notes?: string[]
  source: 'catalog' | 'computed'
  valid?: boolean
  validation?: { ok?: boolean; problems?: string[] }
}

export type ChordDetail = {
  id: string
  name: string
  written: string
  root: string
  quality: string
  family: string
  category: string
  difficulty: number
  notes: string[]
  intervals: string[]
  construction: string
  aliases: string[]
  tuning: string
  capo: number
  positions: Voicing[]
  positionCount: number
  libraryVersion: string
}

export type ChordListItem = {
  id: string
  name: string
  root: string
  quality: string
  family: string
  category: string
  difficulty: number
  notes: string[]
  intervals: string[]
  aliases: string[]
  construction: string
  validPositions: number
  bestPosition: Voicing | null
}

export type ProgressionStep = {
  index: number
  bar: number | null
  startBeats: number | null
  durationBars: number | null
  startSec: number | null
  endSec: number | null
  chord: string
  displayChord: string
  originalChord: string
  confidence?: string | null
  timing: 'measured' | 'inferred' | 'none'
  voicing: Voicing | null
  alternatives: Voicing[]
  available: boolean
  notation?: { canonical: string; aliases: string[] }
}

export type Progression = {
  engine: string
  title: string
  artist: string | null
  source: { kind: string; id?: string; label?: string; jobId?: string }
  basis: string
  basisLabel: string
  timing: 'measured' | 'inferred' | 'none'
  timingLabel: string
  key: string | null
  displayKey: string | null
  transpose: number
  tuning: string
  capo: number
  bpm: number | null
  time: { beats: number; beatType: number }
  sections: { name: string; fromBar?: number | null; toBar?: number | null; fromSec?: number | null; toSec?: number | null; basis?: string }[]
  sectionsBasis: string | null
  steps: ProgressionStep[]
  chords: { original: string; display: string; voicing: Voicing | null; available: boolean }[]
  limitations: string[]
}

export type RhythmPattern = {
  id: string
  name: string
  description: string | null
  subdivision: number
  beatsPerBar: number
  pattern: { step: number; stroke: 'D' | 'U' | '-'; accent: boolean }[]
  difficulty: number
  basis: 'verified-source' | 'suggestion'
  basisLabel: string
  origin: string | null
  source: { id: string; label: string; license: string } | null
}

export type TabEvent = {
  startBeats: number
  durationBeats: number
  string: number | null
  fret: number | null
  note?: string
  stroke?: 'D' | 'U'
  accent?: boolean
  techniques: string[]
  basis: string
  unplayable?: string
  type?: string | null
  dots?: number
  chordTone?: boolean
  tieStart?: boolean
  tieStop?: boolean
  voice?: number
  midi?: number
}

export type TabBar = {
  index: number
  number: string
  startBeats: number
  timeSignature: string
  tempoBpm?: number | null
  chord?: string | null
  chordName?: string | null
  voicing?: { frets: number[]; fingers: number[]; baseFret: number; label?: string | null; source: string } | null
  events: TabEvent[]
  rests: { startBeats: number; durationBeats: number; stroke?: 'D' | 'U' | null }[]
  endings: { number: string | null; type: string | null }[]
}

export type Tab = {
  basis: 'source-tab' | 'computed-positions' | 'suggested-arrangement'
  basisLabel: string
  engine: string
  title: string
  composer: string | null
  source: { kind: string; hasTab: boolean; filename?: string | null; innerFile?: string | null }
  tuning: string
  tuningNotes: string[]
  capo: number
  strings: number
  time: { beats: number; beatType: number }
  tempoBpm: number | null
  key?: { fifths: number; mode: string | null } | null
  bars: TabBar[]
  barCount: number
  repeats: { fromBar: number; toBar: number | null; times: number }[]
  limitations: string[]
  rhythm?: { id: string; name: string; subdivision: number; basis: string } | null
}

export type ScoreMeta = {
  id: string
  name: string
  byte_size: number
  has_tab: boolean | null
  has_score: boolean | null
  score_meta: {
    title?: string
    composer?: string | null
    parts?: number
    measures?: number
    key?: { fifths: number; mode: string | null } | null
    time?: { beats: number; beatType: number } | null
    tuning?: string[] | null
    tempoBpm?: number | null
    hasTab?: boolean
    parserVersion?: string
    tab?: { basis: string; basisLabel: string; bars: number; hasTab: boolean; limitations?: string[] } | null
  } | null
  created_at: string
}

export const QUALITY_LABELS: Record<string, string> = {
  major: 'Maior',
  minor: 'Menor',
  dom7: 'Sétima',
  maj7: 'Sétima maior',
  min7: 'Menor com sétima',
  minmaj7: 'Menor com sétima maior',
  six: 'Sexta',
  min6: 'Menor com sexta',
  sus2: 'Suspenso 2',
  sus4: 'Suspenso 4',
  dim: 'Diminuto',
  dim7: 'Diminuto com sétima',
  aug: 'Aumentado',
  m7b5: 'Meio-diminuto',
  five: 'Power chord',
  add9: 'Nona adicionada',
  nine: 'Nona',
  maj9: 'Maior com nona',
  min9: 'Menor com nona',
}

export const BASIS_BADGE: Record<string, { label: string; tone: string }> = {
  'source-tab': { label: 'Tablatura da fonte', tone: 'pill-lib' },
  'computed-positions': { label: 'Posições calculadas', tone: 'pill-mid' },
  'suggested-arrangement': { label: 'Arranjo sugerido', tone: 'pill-easy' },
}

export function strokeLabel(stroke: 'D' | 'U' | '-') {
  return stroke === 'D' ? 'Desce' : stroke === 'U' ? 'Sobe' : 'Pausa'
}

/** Notas MIDI de uma posição (para tocar o acorde). */
export function voicingMidis(voicing: Voicing, tuningNotes: string[], capo = 0): number[] {
  const semi = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 } as Record<string, number>
  const out: number[] = []
  voicing.frets.forEach((fret, index) => {
    if (fret < 0) return
    const open = tuningNotes[index] ?? 'E2'
    const m = /^([A-G][#b]?)(-?\d)$/.exec(open)
    if (!m) return
    const midi = (Number(m[2]) + 1) * 12 + (semi[m[1]] ?? 0) + capo + fret
    out.push(midi)
  })
  return out
}

export async function fetchSuggestedTab(body: {
  songId?: string
  analysisId?: string
  chords?: (string | { chord: string; bars?: number })[]
  rhythmId?: string
  tuning?: string
  capo?: number
  title?: string
  bpm?: number
  voicingIndex?: number
}): Promise<Tab> {
  const res = await fetch('/api/music/tabs/suggested', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() ?? '' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Não foi possível gerar o arranjo.')
  return data.tab as Tab
}

export async function uploadScore(file: File): Promise<{ score: ScoreMeta; tab: { basis: string; bars: number; hasTab: boolean } | null }> {
  const buffer = await file.arrayBuffer()
  const res = await fetch(`/api/music/scores?filename=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Token': getCsrf() ?? '' },
    body: buffer,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Não foi possível ler o ficheiro.')
  return data
}

export function secondsPerBeat(bpm: number) {
  return 60 / Math.max(20, bpm)
}

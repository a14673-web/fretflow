// Modelo interno de partitura/tablatura + importadores MusicXML e MIDI.
import { noteToMidi, midiToNote } from '@shared/music.mjs'

export interface ScoreNote {
  /** corda: 1 = mais aguda … N = mais grave (como nas tablaturas) */
  string: number
  fret: number
  /** início em tempos (1 tempo = semínima) */
  start: number
  /** duração em tempos */
  duration: number
  midi: number
}

export interface Score {
  title: string
  artist?: string | null
  tempo: number
  timeSignature: [number, number]
  tuning: string[]
  notes: ScoreNote[]
  totalBeats: number
  source: 'authored' | 'musicxml' | 'midi' | 'manual'
  warnings?: string[]
}

export function midiForNote(tuning: string[], string: number, fret: number): number {
  const openIndex = tuning.length - string // string 1 (aguda) = último elemento
  return noteToMidi(tuning[Math.max(0, Math.min(tuning.length - 1, openIndex))]) + fret
}

/** Escolhe corda/casa para uma nota MIDI, preferindo posições baixas. */
export function bestFingering(tuning: string[], midi: number, maxFret = 14): { string: number; fret: number } {
  let best = { string: tuning.length, fret: Math.max(0, midi - noteToMidi(tuning[0])) }
  let bestScore = Infinity
  for (let s = 1; s <= tuning.length; s++) {
    const open = noteToMidi(tuning[tuning.length - s])
    const fret = midi - open
    if (fret < 0 || fret > maxFret) continue
    const score = fret + (s > 3 ? 1.5 : 0)
    if (score < bestScore) { bestScore = score; best = { string: s, fret } }
  }
  return best
}

export function emptyScore(): Score {
  return {
    title: 'Novo exercício',
    tempo: 84,
    timeSignature: [4, 4],
    tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    notes: [],
    totalBeats: 16,
    source: 'authored',
  }
}

export function totalBeatsOf(notes: ScoreNote[], fallback = 16) {
  return notes.reduce((max, n) => Math.max(max, n.start + n.duration), fallback)
}

export function toAsciiTab(score: Score, beatsPerRow = 16): string {
  const rows: string[] = []
  const steps = Math.max(Math.ceil(score.totalBeats), beatsPerRow)
  const label = ['e', 'B', 'G', 'D', 'A', 'E']
  const cellWidth = 4
  for (let rowStart = 0; rowStart < steps; rowStart += beatsPerRow) {
    const rowEnd = Math.min(rowStart + beatsPerRow, steps)
    const lines: string[][] = score.tuning.map(() => Array((rowEnd - rowStart) * cellWidth).fill('-'))
    for (const note of score.notes) {
      if (note.start < rowStart || note.start >= rowEnd) continue
      const lineIndex = score.tuning.length - note.string
      if (lineIndex < 0 || lineIndex >= lines.length) continue
      const pos = Math.round((note.start - rowStart) * cellWidth)
      const text = String(note.fret)
      for (let i = 0; i < text.length && pos + i < lines[lineIndex].length; i++) {
        lines[lineIndex][pos + i] = text[i]
      }
    }
    lines.forEach((line, i) => {
      const name = label[score.tuning.length - 1 - i] ?? '?'
      rows.push(`${name}|${line.join('')}|`)
    })
    rows.push('')
  }
  return rows.join('\n')
}

/** Importa MusicXML (partituras com ou sem tablatura). */
export function parseMusicXml(xml: string): Score {
  const warnings: string[] = []
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Ficheiro MusicXML inválido.')

  const title = doc.querySelector('work-title')?.textContent?.trim()
    || doc.querySelector('movement-title')?.textContent?.trim()
    || doc.querySelector('credit-words')?.textContent?.trim()
    || 'Partitura importada'
  const artist = doc.querySelector('creator')?.textContent?.trim() || null

  const tempoAttr = doc.querySelector('sound[tempo]')?.getAttribute('tempo')
  const perMinute = doc.querySelector('metronome per-minute')?.textContent
  const tempo = Number(tempoAttr || perMinute || 90) || 90

  const divisions = Number(doc.querySelector('divisions')?.textContent || 1) || 1
  const beats = Number(doc.querySelector('time beats')?.textContent || 4) || 4
  const beatType = Number(doc.querySelector('time beat-type')?.textContent || 4) || 4

  // afinação a partir da primeira corda definida (staff-details)
  const tuning: string[] = []
  for (const st of Array.from(doc.querySelectorAll('staff-details > staff-tuning'))) {
    const step = st.querySelector('tuning-step')?.textContent?.trim() || 'E'
    const octave = st.querySelector('tuning-octave')?.textContent?.trim() || '4'
    const alter = Number(st.querySelector('tuning-alter')?.textContent || 0)
    tuning.push(`${step}${alter === 1 ? '#' : alter === -1 ? 'b' : ''}${octave}`)
  }
  const finalTuning = tuning.length === 6 ? tuning.slice().reverse() : ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  if (tuning.length && tuning.length !== 6) warnings.push('A afinação encontrada não tem 6 cordas; foi usada afinação standard.')

  const notes: ScoreNote[] = []
  let beatCursor = 0
  const measures = Array.from(doc.querySelectorAll('part > measure, measure'))
  if (!measures.length) throw new Error('O MusicXML não contém compassos.')

  for (const measure of measures) {
    const attributes = measure.querySelector('attributes')
    let measureBeats = beats
    if (attributes?.querySelector('time beats')) {
      const b = Number(attributes.querySelector('time beats')?.textContent)
      const bt = Number(attributes.querySelector('time beat-type')?.textContent)
      if (b && bt) measureBeats = (b * 4) / bt
    }
    let localBeat = 0
    for (const child of Array.from(measure.children)) {
      if (child.tagName === 'note') {
        const durationDiv = Number(child.querySelector('duration')?.textContent || divisions)
        const durBeats = durationDiv / divisions
        const isChord = Boolean(child.querySelector('chord'))
        const isRest = Boolean(child.querySelector('rest'))
        if (!isChord) localBeat = localBeat // mantém
        const startBeat = isChord ? beatCursor : beatCursor
        if (!isRest) {
          const step = child.querySelector('pitch > step')?.textContent?.trim()
          const octave = child.querySelector('pitch > octave')?.textContent?.trim()
          const alter = Number(child.querySelector('pitch > alter')?.textContent || 0)
          if (step && octave) {
            const name = `${step}${alter === 1 ? '#' : alter === -1 ? 'b' : ''}${octave}`
            let midi: number
            try { midi = noteToMidi(name) } catch {
              warnings.push(`Nota ignorada: ${name}`)
              continue
            }
            const xmlString = child.querySelector('technical > string')?.textContent
            const xmlFret = child.querySelector('technical > fret')?.textContent
            let string: number
            let fret: number
            if (xmlString && xmlFret !== undefined && xmlFret !== null) {
              string = Number(xmlString)
              fret = Number(xmlFret)
            } else {
              const guess = bestFingering(finalTuning, midi)
              string = guess.string
              fret = guess.fret
            }
            notes.push({ string, fret, start: startBeat, duration: Math.max(durBeats, 0.25), midi })
          }
        }
        if (!isChord) beatCursor += durBeats
      } else if (child.tagName === 'backup') {
        const div = Number(child.querySelector('duration')?.textContent || 0)
        beatCursor -= div / divisions
      } else if (child.tagName === 'forward') {
        const div = Number(child.querySelector('duration')?.textContent || 0)
        beatCursor += div / divisions
      }
    }
    // garante alinhamento do compasso
    beatCursor = Math.max(beatCursor, beatCursor)
  }

  if (!notes.length) throw new Error('Não foram encontradas notas no MusicXML.')

  return {
    title, artist, tempo,
    timeSignature: [beats, beatType] as [number, number],
    tuning: finalTuning,
    notes,
    totalBeats: totalBeatsOf(notes),
    source: 'musicxml',
    warnings,
  }
}

/** Importa MIDI (formato 0/1, eventos de nota com tempo). */
export function parseMidi(buffer: ArrayBuffer): Score {
  const view = new DataView(buffer)
  const readStr = (offset: number, len: number) =>
    Array.from({ length: len }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join('')

  if (readStr(0, 4) !== 'MThd') throw new Error('Ficheiro MIDI inválido.')
  const headerLen = view.getUint32(4)
  const format = view.getUint16(8)
  const ntrks = view.getUint16(10)
  const division = view.getUint16(12)
  if (division & 0x8000) throw new Error('MIDI com SMPTE não é suportado.')
  let offset = 8 + headerLen

  interface Ev { tick: number; type: number; a: number; b: number }
  const events: Ev[] = []
  let tempo = 500000

  const readVar = (o: number): [number, number] => {
    let value = 0
    let c: number
    do {
      c = view.getUint8(o++)
      value = (value << 7) | (c & 0x7f)
    } while (c & 0x80)
    return [value, o]
  }

  for (let t = 0; t < ntrks; t++) {
    if (readStr(offset, 4) !== 'MTrk') break
    const len = view.getUint32(offset + 4)
    let p = offset + 8
    const end = p + len
    let tick = 0
    let running = 0
    while (p < end) {
      const [delta, np] = readVar(p)
      p = np
      tick += delta
      let status = view.getUint8(p)
      if (status & 0x80) { p++; if (status < 0xf0) running = status } else status = running
      const type = status & 0xf0
      if (status === 0xff) {
        const metaType = view.getUint8(p); p++
        const [mlen, mp] = readVar(p); p = mp
        if (metaType === 0x51 && mlen === 3) {
          tempo = (view.getUint8(p) << 16) | (view.getUint8(p + 1) << 8) | view.getUint8(p + 2)
        }
        p += mlen
      } else if (status === 0xf0 || status === 0xf7) {
        const [mlen, mp] = readVar(p); p = mp + mlen
      } else if (type === 0x90 || type === 0x80) {
        const note = view.getUint8(p)
        const vel = view.getUint8(p + 1)
        p += 2
        if (type === 0x90 && vel > 0) events.push({ tick, type: 0x90, a: note, b: vel })
        else events.push({ tick, type: 0x80, a: note, b: 0 })
      } else if (type === 0xc0 || type === 0xd0) {
        p += 1
      } else {
        p += 2
      }
    }
    offset = end
  }

  if (!events.length) throw new Error('O MIDI não contém notas.')

  const bpm = Math.round(60000000 / tempo)
  const ticksPerBeat = division
  const active = new Map<number, number>()
  const notes: ScoreNote[] = []
  const sorted = events.slice().sort((a, b) => a.tick - b.tick)
  for (const ev of sorted) {
    if (ev.type === 0x90) {
      active.set(ev.a, ev.tick)
    } else if (ev.type === 0x80 && active.has(ev.a)) {
      const startTick = active.get(ev.a)!
      active.delete(ev.a)
      const start = startTick / ticksPerBeat
      const duration = Math.max((ev.tick - startTick) / ticksPerBeat, 0.25)
      const { string, fret } = bestFingering(['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], ev.a)
      notes.push({ string, fret, start, duration, midi: ev.a })
    }
  }

  return {
    title: 'MIDI importado',
    tempo: Number.isFinite(bpm) && bpm > 20 && bpm < 320 ? bpm : 90,
    timeSignature: [4, 4],
    tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    notes,
    totalBeats: totalBeatsOf(notes),
    source: 'midi',
    warnings: format === 1 ? ['MIDI formato 1: todas as pistas foram combinadas numa só linha.'] : undefined,
  }
}

export function scoreToJson(score: Score) {
  return JSON.parse(JSON.stringify(score))
}

export function noteNameOf(midi: number) {
  return midiToNote(Math.round(midi))
}

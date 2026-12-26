// FretFlow :: motor de tablaturas.
//
// Três origens, sempre identificadas no resultado:
//   1. `source-tab`           — a tablatura veio do ficheiro (MusicXML com <string>/<fret>);
//   2. `computed-positions`   — o ficheiro traz notas mas não tablatura: as posições
//                               são calculadas pelo FretFlow (e diz-se isso);
//   3. `suggested-arrangement`— não há transcrição: é um arranjo de acompanhamento
//                               gerado a partir dos acordes, marcado como sugestão.
//
// Nunca se apresenta um arranjo gerado como transcrição original.

import { TUNINGS, noteToMidi, midiToNote } from '../../../../shared/music.mjs'
import { getChord } from './library.js'

export const TAB_ENGINE_VERSION = 'fretflow-tab-1'

const BASIS_LABEL = {
  'source-tab': 'Tablatura do ficheiro original',
  'computed-positions': 'Posições calculadas pelo FretFlow a partir das notas do ficheiro (não é a tablatura original)',
  'suggested-arrangement': 'Arranjo sugerido pelo FretFlow a partir dos acordes — não é uma transcrição',
}

/**
 * Escolhe corda e traste para uma nota MIDI, minimizando o salto de mão.
 * Devolve { string, fret } ou { unplayable: true, reason }.
 */
export function assignPosition(midi, tuningNotes, { previous = null, maxFret = 19 } = {}) {
  const candidates = []
  tuningNotes.forEach((openNote, index) => {
    const open = noteToMidi(openNote)
    const fret = midi - open
    if (fret < 0 || fret > maxFret) return
    // tuningNotes vai da corda mais grave para a mais aguda; a tablatura numera
    // as cordas com a 1.ª a ser a mais aguda
    candidates.push({ string: tuningNotes.length - index, fret, open, midi })
  })
  if (!candidates.length) {
    return {
      unplayable: true,
      reason: `a nota ${midiToNote(midi)} está fora do âmbito desta afinação`,
    }
  }
  const scored = candidates.map((c) => {
    const movement = previous == null ? 0 : Math.abs(c.fret - previous)
    const openBonus = c.fret === 0 ? 1.5 : 0
    return { ...c, cost: movement + c.fret * 0.08 - openBonus }
  })
  scored.sort((a, b) => a.cost - b.cost)
  return { string: scored[0].string, fret: scored[0].fret }
}

function beatsPerQuarter(time) {
  // em 4/4 um tempo = 1 quarto; em 6/8 um tempo = 1 colcheia pontuada
  if (!time) return 1
  return time.beatType === 8 ? 0.5 : 1
}

/**
 * Tablatura a partir de um MusicXML já lido (`parseMusicXml`).
 * @param {object} parsed
 * @param {{tuning?:string, capo?:number, preferTabPart?:boolean}} opts
 */
export function tabFromScore(parsed, { tuning = null, capo = null } = {}) {
  const part = parsed.parts.find((p) => p.measures.some((m) => m.notes.some((n) => !n.rest && n.string != null && n.fret != null)))
    ?? parsed.parts[0]
  if (!part) throw new Error('O documento não tem partes.')

  const tuningNotes = tuning
    ? (TUNINGS[tuning]?.notes ?? parsed.tuning ?? TUNINGS.standard.notes)
    : (parsed.tuning ?? TUNINGS.standard.notes)
  const tuningName = Object.entries(TUNINGS).find(([, t]) => t.notes.join(',') === tuningNotes.join(','))?.[0] ?? 'custom'
  const effectiveCapo = capo ?? parsed.capo ?? 0
  const limitations = []
  const sourceHasTab = part.measures.some((m) => m.notes.some((n) => !n.rest && n.string != null && n.fret != null))
  const basis = sourceHasTab ? 'source-tab' : 'computed-positions'
  if (!sourceHasTab) {
    limitations.push('O ficheiro não trazia tablatura: as cordas e os trastes foram calculados pelo FretFlow a partir das notas.')
  }
  if (!parsed.tuning) limitations.push('O ficheiro não declara afinação; foi assumida afinação padrão.')

  const time = parsed.time ?? { beats: 4, beatType: 4 }
  const bpq = beatsPerQuarter(time)
  const repeats = []
  const bars = []
  let previousFret = null
  let unplayableCount = 0

  for (const [barIndex, measure] of part.measures.entries()) {
    const events = []
    const rests = []
    const divisions = measure.attributes?.divisions ?? part.divisions ?? 1
    for (const note of measure.notes) {
      const startBeats = (note.start / divisions) * bpq
      const durationBeats = (note.duration / divisions) * bpq
      if (note.rest) {
        rests.push({ startBeats, durationBeats, voice: note.voice })
        continue
      }
      let string = note.string
      let fret = note.fret
      let positionBasis = basis
      let unplayable = null
      if (string == null || fret == null) {
        const position = assignPosition(note.midi, tuningNotes, { previous: previousFret })
        if (position.unplayable) {
          unplayable = position.reason
          unplayableCount += 1
          events.push({
            startBeats, durationBeats, voice: note.voice, midi: note.midi, note: midiToNote(note.midi),
            string: null, fret: null, unplayable: position.reason, basis: 'unplayable',
            techniques: note.techniques ?? [], type: note.type, dots: note.dots,
          })
          continue
        }
        string = position.string
        fret = position.fret
        positionBasis = 'computed-positions'
      }
      previousFret = fret
      events.push({
        startBeats,
        durationBeats,
        voice: note.voice,
        midi: note.midi,
        note: midiToNote(note.midi),
        string,
        fret,
        chordTone: Boolean(note.chordTone),
        techniques: note.techniques ?? [],
        type: note.type ?? null,
        dots: note.dots ?? 0,
        tieStart: Boolean(note.tieStart),
        tieStop: Boolean(note.tieStop),
        basis: positionBasis,
      })
    }
    for (const repeat of measure.repeats ?? []) {
      if (repeat.direction === 'forward') repeats.push({ fromBar: barIndex + 1, toBar: null, times: repeat.times ?? 2 })
      else {
        const open = [...repeats].reverse().find((r) => r.toBar == null)
        if (open) open.toBar = barIndex + 1
        else repeats.push({ fromBar: 1, toBar: barIndex + 1, times: repeat.times ?? 2 })
      }
    }
    bars.push({
      index: barIndex,
      number: measure.number,
      startBeats: barIndex * time.beats,
      timeSignature: `${time.beats}/${time.beatType}`,
      tempoBpm: measure.tempoBpm ?? null,
      events,
      rests,
      endings: measure.endings ?? [],
    })
  }

  if (unplayableCount) {
    limitations.push(`${unplayableCount} nota(s) não cabem na afinação escolhida e estão assinaladas, não inventadas.`)
  }
  if (!sourceHasTab && !limitations.length) {
    limitations.push('Posições calculadas: um guitarrista pode tocar as mesmas notas noutro sítio do braço.')
  }

  return {
    basis,
    basisLabel: BASIS_LABEL[basis],
    engine: TAB_ENGINE_VERSION,
    title: parsed.title,
    composer: parsed.composer,
    source: {
      kind: parsed.container?.format === 'mxl' ? 'mxl' : 'musicxml',
      innerFile: parsed.container?.innerFile ?? null,
      hasTab: sourceHasTab,
      filename: parsed.filename ?? null,
    },
    tuning: tuningName,
    tuningNotes,
    capo: effectiveCapo,
    strings: tuningNotes.length,
    time,
    tempoBpm: parsed.tempoBpm ?? null,
    key: parsed.key ?? null,
    bars,
    barCount: bars.length,
    repeats,
    measures: part.measures.length,
    partName: part.name,
    partCount: parsed.partCount,
    hasChordsOnly: false,
    limitations,
  }
}

/**
 * Arranjo sugerido: acordes + padrão de ritmo → tablatura de acompanhamento.
 * Marcado sempre como sugestão; a posição de cada acorde vem da biblioteca
 * validada (nunca é inventada à mão).
 *
 * @param {{chords:Array<{chord:string, bars?:number}>, time?:{beats:number,beatType:number}, bpm?:number}} progression
 * @param {{pattern?:object, tuning?:string, capo?:number, voicingIndex?:number}} opts
 */
export async function tabFromProgression(progression, { pattern = null, tuning = 'standard', capo = 0, voicingIndex = 0 } = {}) {
  const time = progression.time ?? { beats: 4, beatType: 4 }
  const patternDef = pattern ?? {
    subdivision: time.beats,
    beatsPerBar: time.beats,
    pattern: Array.from({ length: time.beats }, (_, i) => ({ step: i, stroke: 'D', accent: i === 0 })),
  }
  const steps = patternDef.pattern ?? []
  const subdivision = patternDef.subdivision ?? steps.length ?? time.beats
  const bars = []
  const limitations = []
  const cache = new Map()
  let barIndex = 0

  for (const chordStep of progression.chords ?? []) {
    const barCount = Math.max(1, Math.min(16, Number(chordStep.bars ?? 1)))
    let chord = null
    if (chordStep.chord && chordStep.chord !== 'N') {
      if (!cache.has(chordStep.chord)) cache.set(chordStep.chord, await getChord(chordStep.chord, { tuning, capo }))
      chord = cache.get(chordStep.chord)
    }
    if (chordStep.chord && chordStep.chord !== 'N' && (!chord || !chord.positions.length)) {
      limitations.push(`${chordStep.chord}: sem posição tocável na biblioteca — a barra fica vazia em vez de inventada.`)
    }
    const voicing = chord?.positions?.[Math.min(voicingIndex, (chord?.positions?.length ?? 1) - 1)] ?? null
    for (let b = 0; b < barCount; b += 1) {
      const events = []
      const rests = []
      for (const step of steps) {
        const startBeats = (step.step / subdivision) * time.beats
        const durationBeats = time.beats / subdivision
        if (!step.stroke || step.stroke === '-') {
          rests.push({ startBeats, durationBeats, stroke: null })
          continue
        }
        if (!voicing) {
          rests.push({ startBeats, durationBeats, stroke: step.stroke })
          continue
        }
        const strings = voicing.frets
          .map((fret, index) => ({ string: voicing.frets.length - index, fret }))
          .filter((s) => s.fret >= 0)
          .sort((a, b) => b.string - a.string)
        const chosen = step.stroke === 'U' ? strings.slice(-3) : strings
        for (const s of chosen) {
          events.push({
            startBeats,
            durationBeats,
            string: s.string,
            fret: s.fret,
            // tuningNotes[0] é a corda mais grave: corda n → índice (total - n)
            note: midiToNote(noteToMidi((TUNINGS[tuning]?.notes ?? TUNINGS.standard.notes)[
              (TUNINGS[tuning]?.notes ?? TUNINGS.standard.notes).length - s.string]) + capo + s.fret),
            stroke: step.stroke,
            accent: Boolean(step.accent),
            basis: 'suggested-arrangement',
            techniques: [],
          })
        }
      }
      bars.push({
        index: barIndex,
        number: String(barIndex + 1),
        startBeats: barIndex * time.beats,
        timeSignature: `${time.beats}/${time.beatType}`,
        chord: chordStep.chord ?? null,
        chordName: chord?.name ?? chordStep.chord ?? null,
        voicing: voicing
          ? { frets: voicing.frets, fingers: voicing.fingers, baseFret: voicing.baseFret, label: voicing.label, source: voicing.source }
          : null,
        events,
        rests,
        endings: [],
      })
      barIndex += 1
    }
  }

  limitations.push('Arranjo de acompanhamento gerado a partir dos acordes e do padrão de ritmo escolhido.')
  limitations.push('Não reproduz a transcrição original da gravação: é uma forma de praticar a progressão.')
  if (pattern?.basis === 'suggestion') limitations.push(`O padrão de ritmo «${pattern.name}» é uma sugestão do FretFlow.`)

  return {
    basis: 'suggested-arrangement',
    basisLabel: BASIS_LABEL['suggested-arrangement'],
    engine: TAB_ENGINE_VERSION,
    title: progression.title ?? 'Arranjo sugerido',
    composer: null,
    source: { kind: 'generated', hasTab: false, progression: progression.source ?? null },
    tuning,
    tuningNotes: TUNINGS[tuning]?.notes ?? TUNINGS.standard.notes,
    capo: Number(capo) || 0,
    strings: 6,
    time,
    tempoBpm: progression.bpm ?? null,
    bars,
    barCount: bars.length,
    repeats: progression.repeats ?? [],
    hasChordsOnly: true,
    limitations,
    rhythm: pattern ? { id: pattern.id, name: pattern.name, subdivision, basis: pattern.basis } : null,
  }
}

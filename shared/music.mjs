// FretFlow :: núcleo de teoria musical partilhado por servidor e cliente.
// Tudo aqui é determinístico e verificável: notas derivadas de intervalos reais.

export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
export const SOLFEGE_PT = { C: 'Dó', D: 'Ré', E: 'Mi', F: 'Fá', G: 'Sol', A: 'Lá', B: 'Si' }

export const INTERVAL_NAMES_PT = {
  0: '1ª (uníssono)', 1: '2ª menor', 2: '2ª maior', 3: '3ª menor', 4: '3ª maior',
  5: '4ª perfeita', 6: 'trítono', 7: '5ª perfeita', 8: '6ª menor', 9: '6ª maior',
  10: '7ª menor', 11: '7ª maior', 12: '8ª', 14: '9ª', 17: '11ª', 21: '13ª',
}

export const INTERVAL_SHORT_PT = {
  0: '1', 1: 'b2', 2: '2', 3: 'b3', 4: '3', 5: '4', 6: 'b5', 7: '5',
  8: 'b6', 9: '6', 10: 'b7', 11: '7', 12: '8', 14: '9', 15: 'b9', 17: '11', 18: '#11', 21: '13',
}

export function noteIndex(name) {
  const n = name.trim().toUpperCase().replace('♯', '#').replace('♭', 'b')
  const sharp = SHARP_NAMES.indexOf(n)
  if (sharp >= 0) return sharp
  const flat = FLAT_NAMES.findIndex((f) => f.toUpperCase() === n)
  return flat
}

export function pcName(pc, preferFlats = false) {
  const i = ((pc % 12) + 12) % 12
  return preferFlats ? FLAT_NAMES[i] : SHARP_NAMES[i]
}

/** Nota com oitava (ex.: E2, A2, C#4) → número MIDI */
export function noteToMidi(note) {
  const m = /^([A-Ga-g][#b]?)(-?\d)$/.exec(note.trim())
  if (!m) throw new Error(`Nota inválida: ${note}`)
  const pc = noteIndex(m[1])
  const octave = Number(m[2])
  return (octave + 1) * 12 + pc
}

export function midiToNote(midi) {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  return `${SHARP_NAMES[pc]}${octave}`
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

/** Afinações (da corda mais grave para a mais aguda). */
export const TUNINGS = {
  standard: { name: 'Standard (E A D G B E)', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], strings: 6 },
  dropD: { name: 'Drop D (D A D G B E)', notes: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'], strings: 6 },
  halfStepDown: { name: 'Meio-tom abaixo (Eb Ab Db Gb Bb Eb)', notes: ['D#2', 'G#2', 'C#3', 'F#3', 'A#3', 'D#4'], strings: 6 },
  fullStepDown: { name: 'Um tom abaixo (D G C F A D)', notes: ['D2', 'G2', 'C3', 'F3', 'A3', 'D4'], strings: 6 },
  openG: { name: 'Open G (D G D G B D)', notes: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'], strings: 6 },
  openD: { name: 'Open D (D A D F# A D)', notes: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'], strings: 6 },
  dadgad: { name: 'DADGAD (D A D G A D)', notes: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'], strings: 6 },
  twelveString: { name: '12 cordas (E A D G B E ×2)', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], strings: 12 },
}

/** Posição de uma nota no braço; frets = número de casas. */
export function noteAt(openNote, fret) {
  return midiToNote(noteToMidi(openNote) + fret)
}

export function fretboardNotes(openNotes, fretCount) {
  return openNotes.map((open, stringIndex) => {
    const cells = []
    for (let fret = 0; fret <= fretCount; fret++) {
      const midi = noteToMidi(open) + fret
      cells.push({ fret, note: midiToNote(midi), pc: pcName(midi), midi })
    }
    return { stringIndex, open, cells }
  })
}

/** Fórmulas de acordes (semitons a partir da fundamental). */
export const CHORD_FORMULAS = {
  major: { intervals: [0, 4, 7], label: 'Maior', essential: [0, 4], construction: 'Fundamental + 3ª maior + 5ª perfeita' },
  minor: { intervals: [0, 3, 7], label: 'Menor', essential: [0, 3], construction: 'Fundamental + 3ª menor + 5ª perfeita' },
  dom7: { intervals: [0, 4, 7, 10], label: 'Sétima', essential: [0, 4, 10], construction: 'Acorde maior + 7ª menor' },
  maj7: { intervals: [0, 4, 7, 11], label: 'Maior com sétima maior', essential: [0, 4, 11], construction: 'Acorde maior + 7ª maior' },
  min7: { intervals: [0, 3, 7, 10], label: 'Menor com sétima', essential: [0, 3, 10], construction: 'Acorde menor + 7ª menor' },
  minmaj7: { intervals: [0, 3, 7, 11], label: 'Menor com sétima maior', essential: [0, 3, 11], construction: 'Acorde menor + 7ª maior' },
  dim: { intervals: [0, 3, 6], label: 'Diminuto', essential: [0, 3, 6], construction: 'Fundamental + 3ª menor + 5ª diminuta' },
  dim7: { intervals: [0, 3, 6, 9], label: 'Diminuto com sétima', essential: [0, 3, 6, 9], construction: 'Acorde diminuto + 7ª diminuta' },
  aug: { intervals: [0, 4, 8], label: 'Aumentado', essential: [0, 4, 8], construction: 'Fundamental + 3ª maior + 5ª aumentada' },
  sus2: { intervals: [0, 2, 7], label: 'Suspenso 2', essential: [0, 2, 7], construction: 'Fundamental + 2ª maior + 5ª perfeita (sem 3ª)' },
  sus4: { intervals: [0, 5, 7], label: 'Suspenso 4', essential: [0, 5, 7], construction: 'Fundamental + 4ª perfeita + 5ª perfeita (sem 3ª)' },
  six: { intervals: [0, 4, 7, 9], label: 'Sexta', essential: [0, 4, 7, 9], construction: 'Acorde maior + 6ª maior' },
  min6: { intervals: [0, 3, 7, 9], label: 'Menor com sexta', essential: [0, 3, 7, 9], construction: 'Acorde menor + 6ª maior' },
  nine: { intervals: [0, 4, 7, 10, 2], label: 'Nona', essential: [0, 4, 10, 2], construction: 'Acorde de sétima dominante + 9ª' },
  maj9: { intervals: [0, 4, 7, 11, 2], label: 'Maior com nona', essential: [0, 4, 11, 2], construction: 'Acorde maior com 7ª maior + 9ª' },
  min9: { intervals: [0, 3, 7, 10, 2], label: 'Menor com nona', essential: [0, 3, 10, 2], construction: 'Acorde menor com sétima + 9ª' },
  add9: { intervals: [0, 4, 7, 2], label: 'Adicionada nona', essential: [0, 4, 7, 2], construction: 'Acorde maior + 9ª (sem 7ª)' },
  m7b5: { intervals: [0, 3, 6, 10], label: 'Meio-diminuto', essential: [0, 3, 6, 10], construction: 'Fundamental + 3ª menor + 5ª diminuta + 7ª menor' },
  five: { intervals: [0, 7], label: 'Power chord (5ª)', essential: [0, 7], construction: 'Apenas fundamental e 5ª perfeita' },
}

export const CHORD_SUFFIX = {
  major: '', minor: 'm', dom7: '7', maj7: 'maj7', min7: 'm7', minmaj7: 'mMaj7',
  dim: 'dim', dim7: 'dim7', aug: 'aug', sus2: 'sus2', sus4: 'sus4', six: '6',
  min6: 'm6', nine: '9', maj9: 'maj9', min9: 'm9', add9: 'add9', m7b5: 'm7b5', five: '5',
}

export function chordNotes(rootPc, quality, preferFlats = false) {
  const formula = CHORD_FORMULAS[quality] || CHORD_FORMULAS.major
  return formula.intervals.map((i) => pcName(rootPc + i, preferFlats))
}

/** Escalas com intervalos reais. */
export const SCALES = {
  major: { name: 'Maior (Jónia)', intervals: [0, 2, 4, 5, 7, 9, 11], mood: 'alegre, resolvida' },
  minorNatural: { name: 'Menor natural (Eólia)', intervals: [0, 2, 3, 5, 7, 8, 10], mood: 'melancólica, estável' },
  minorHarmonic: { name: 'Menor harmónica', intervals: [0, 2, 3, 5, 7, 8, 11], mood: 'dramática, oriental' },
  minorMelodic: { name: 'Menor melódica', intervals: [0, 2, 3, 5, 7, 9, 11], mood: 'jazzística, ascendente' },
  dorian: { name: 'Dória', intervals: [0, 2, 3, 5, 7, 9, 10], mood: 'suave, modos de rock/funk' },
  phrygian: { name: 'Frígia', intervals: [0, 1, 3, 5, 7, 8, 10], mood: 'espanhola, tensa' },
  lydian: { name: 'Lídia', intervals: [0, 2, 4, 6, 7, 9, 11], mood: 'etérea, sonhadora' },
  mixolydian: { name: 'Mixolídia', intervals: [0, 2, 4, 5, 7, 9, 10], mood: 'blues/rock maior' },
  locrian: { name: 'Lócria', intervals: [0, 1, 3, 5, 6, 8, 10], mood: 'instável' },
  pentatonicMajor: { name: 'Pentatónica maior', intervals: [0, 2, 4, 7, 9], mood: 'universal, cantável' },
  pentatonicMinor: { name: 'Pentatónica menor', intervals: [0, 3, 5, 7, 10], mood: 'rock e blues' },
  blues: { name: 'Blues', intervals: [0, 3, 5, 6, 7, 10], mood: 'blues, tensão expressiva' },
  harmonicMajor: { name: 'Maior harmónica', intervals: [0, 2, 4, 5, 7, 8, 11], mood: 'jazz exótico' },
  wholeTone: { name: 'Tons inteiros', intervals: [0, 2, 4, 6, 8, 10], mood: 'flutuante' },
  chromatic: { name: 'Cromática', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], mood: 'exercício técnico' },
}

export function scaleNotes(rootPc, scaleKey, preferFlats = false) {
  const scale = SCALES[scaleKey]
  if (!scale) throw new Error(`Escala desconhecida: ${scaleKey}`)
  return scale.intervals.map((i) => pcName(rootPc + i, preferFlats))
}

/** Graus de uma escala para um acorde (para o laboratório de improvisação). */
export function chordScaleFit(quality) {
  switch (quality) {
    case 'major': case 'maj7': case 'add9': case 'maj9': case 'six':
      return ['major', 'lydian', 'pentatonicMajor']
    case 'minor': case 'min7': case 'min9': case 'min6':
      return ['minorNatural', 'dorian', 'pentatonicMinor']
    case 'dom7': case 'nine':
      return ['mixolydian', 'blues', 'pentatonicMinor']
    case 'dim': case 'dim7': case 'm7b5':
      return ['locrian', 'minorHarmonic']
    case 'aug':
      return ['wholeTone', 'lydian']
    default:
      return ['major', 'pentatonicMajor']
  }
}

/** Campo harmónico maior e menor natural (tríades + sétimas). */
export const HARMONIC_FIELD_MAJOR = [
  { degree: 'I', quality: 'maj7', fn: 'Tónica' },
  { degree: 'ii', quality: 'min7', fn: 'Subdominante relativa' },
  { degree: 'iii', quality: 'min7', fn: 'Mediante' },
  { degree: 'IV', quality: 'maj7', fn: 'Subdominante' },
  { degree: 'V', quality: 'dom7', fn: 'Dominante' },
  { degree: 'vi', quality: 'min7', fn: 'Relativa menor' },
  { degree: 'vii', quality: 'm7b5', fn: 'Subdominante menor / dominante sem fundamental' },
]

export function harmonicField(rootPc, mode = 'major') {
  const scale = mode === 'minor' ? SCALES.minorNatural.intervals : SCALES.major.intervals
  const qualities = mode === 'minor'
    ? ['min7', 'm7b5', 'maj7', 'min7', 'min7', 'maj7', 'dom7']
    : HARMONIC_FIELD_MAJOR.map((d) => d.quality)
  return scale.map((semi, i) => ({
    degree: HARMONIC_FIELD_MAJOR[i].degree,
    root: pcName(rootPc + semi),
    quality: qualities[i],
    name: `${pcName(rootPc + semi)}${CHORD_SUFFIX[qualities[i]]}`,
    notes: chordNotes(rootPc + semi, qualities[i]),
  }))
}

/** Progressões comuns, descritas em graus (transportáveis para qualquer tonalidade). */
export const PROGRESSIONS = [
  { id: 'i-vi-iv-v', name: 'I – V – vi – IV', degrees: [0, 4, 5, 3], mood: 'Pop universal', example: 'a progressão mais usada na música pop' },
  { id: 'ii-v-i', name: 'ii – V – I', degrees: [1, 4, 0], mood: 'Jazz', example: 'cadência clássica do jazz' },
  { id: 'i-iv-v', name: 'I – IV – V', degrees: [0, 3, 4], mood: 'Rock/Blues', example: 'base do rock and roll' },
  { id: 'i-v-vi-iii-iv', name: 'I – V – vi – iii – IV', degrees: [0, 4, 5, 2, 3], mood: 'Balada', example: 'progressão de baladas emocionais' },
  { id: 'vi-iv-i-v', name: 'vi – IV – I – V', degrees: [5, 3, 0, 4], mood: 'Pop melancólico', example: 'rotação da progressão pop' },
  { id: 'i-bvii-iv', name: 'I – bVII – IV', degrees: [0, 10, 3], mood: 'Rock', example: 'som modal de rock clássico' },
  { id: '12bar-blues', name: 'Blues de 12 compassos', degrees: [0, 0, 0, 0, 3, 3, 0, 0, 4, 3, 0, 4], mood: 'Blues', example: 'forma I–IV–V em 12 compassos' },
  { id: 'i-v-vi-iv', name: 'I – vi – IV – V', degrees: [0, 5, 3, 4], mood: 'Anos 50', example: 'progressão doo-wop' },
]

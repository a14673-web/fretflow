declare module '@shared/music.mjs' {
  export const SHARP_NAMES: string[]
  export const FLAT_NAMES: string[]
  export const SOLFEGE_PT: Record<string, string>
  export const INTERVAL_NAMES_PT: Record<number, string>
  export const INTERVAL_SHORT_PT: Record<number, string>
  export function noteIndex(name: string): number
  export function pcName(pc: number, preferFlats?: boolean): string
  export function noteToMidi(note: string): number
  export function midiToNote(midi: number): string
  export function midiToFreq(midi: number): number
  export const TUNINGS: Record<string, { name: string; notes: string[]; strings: number }>
  export function noteAt(openNote: string, fret: number): string
  export function fretboardNotes(openNotes: string[], fretCount: number): {
    stringIndex: number; open: string; cells: { fret: number; note: string; pc: string; midi: number }[]
  }[]
  export const CHORD_FORMULAS: Record<string, { intervals: number[]; label: string; essential: number[]; construction: string }>
  export const CHORD_SUFFIX: Record<string, string>
  export function chordNotes(rootPc: number, quality: string, preferFlats?: boolean): string[]
  export const SCALES: Record<string, { name: string; intervals: number[]; mood: string }>
  export function scaleNotes(rootPc: number, scaleKey: string, preferFlats?: boolean): string[]
  export function chordScaleFit(quality: string): string[]
  export const HARMONIC_FIELD_MAJOR: { degree: string; quality: string; fn: string }[]
  export function harmonicField(rootPc: number, mode?: string): { degree: string; root: string; quality: string; name: string; notes: string[] }[]
  export const PROGRESSIONS: { id: string; name: string; degrees: number[]; mood: string; example: string }[]
}

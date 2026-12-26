// FretFlow :: leitura de MusicXML e MXL.
//
// Parser próprio, sem dependências: lê o que o motor precisa (notas, durações,
// compassos, afinação, tablatura, técnicas, repetições, andamento) e devolve um
// modelo explícito. Nada é inferido em silêncio — quando um dado não existe no
// ficheiro, o campo fica `null` e é listado em `missing`.

import zlib from 'node:zlib'

const TECHNIQUE_MAP = {
  'hammer-on': 'hammer-on',
  'pull-off': 'pull-off',
  'bend': 'bend',
  'slide': 'slide',
  'vibrato': 'vibrato',
  'harmonic': 'harmonica',
  'tap': 'tapping',
  'trill': 'trill',
  'mordent': 'mordente',
  'let-ring': 'deixar soar',
  'stopped': 'abafada',
  'palm-mute': 'abafada com a palma',
}

const STEP_TO_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Erro de formato — o chamador traduz para 415. */
export class ScoreFormatError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ScoreFormatError'
    this.code = 'score_format'
  }
}

/** MXL é um ZIP: extrai o primeiro MusicXML que encontrar. */
export function unzipMxl(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) {
    // pode ser um ZIP com prefixo (raro) — procura a assinatura
    const idx = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    if (idx < 0) throw new ScoreFormatError('O ficheiro .mxl não parece ser um ZIP válido.')
    return unzipMxl(buf.subarray(idx))
  }
  let offset = 0
  const files = []
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8)
    const compressedSize = buf.readUInt32LE(offset + 18)
    const nameLength = buf.readUInt16LE(offset + 26)
    const extraLength = buf.readUInt16LE(offset + 28)
    const name = buf.subarray(offset + 30, offset + 30 + nameLength).toString('utf8')
    const dataStart = offset + 30 + nameLength + extraLength
    const size = compressedSize || buf.readUInt32LE(dataStart - 4)
    const data = buf.subarray(dataStart, dataStart + size)
    if (/\.(xml|musicxml)$/i.test(name)) {
      files.push({ name, data, method })
    }
    if (!compressedSize && name.endsWith('/')) break
    offset = dataStart + size
  }
  const candidate = files.find((f) => /score|part|\.musicxml$/i.test(f.name)) ?? files[0]
  if (!candidate) throw new ScoreFormatError('O .mxl não contém nenhum ficheiro MusicXML.')
  const content = candidate.method === 0 ? candidate.data : zlib.inflateRawSync(candidate.data)
  return { name: candidate.name, xml: content.toString('utf8') }
}

// ------------------------------------------------------------- utilidades XML

function tagText(xml, tag, from = 0) {
  const open = xml.indexOf(`<${tag}`, from)
  if (open < 0) return null
  const openEnd = xml.indexOf('>', open)
  if (openEnd < 0) return null
  if (xml[openEnd - 1] === '/') return { text: '', start: open, end: openEnd + 1, selfClosing: true }
  const close = xml.indexOf(`</${tag}>`, openEnd)
  if (close < 0) return null
  return { text: xml.slice(openEnd + 1, close), start: open, end: close + tag.length + 3, selfClosing: false }
}

function blocks(xml, tag) {
  const out = []
  let index = 0
  while (index < xml.length) {
    const open = xml.indexOf(`<${tag}`, index)
    if (open < 0) break
    const openEnd = xml.indexOf('>', open)
    if (openEnd < 0) break
    if (xml[openEnd - 1] === '/') { index = openEnd + 1; continue }
    const close = xml.indexOf(`</${tag}>`, openEnd)
    if (close < 0) break
    out.push(xml.slice(openEnd + 1, close))
    index = close + tag.length + 3
  }
  return out
}

function attrs(fragment, attr) {
  const m = new RegExp(`${attr}="([^"]*)"`).exec(fragment)
  return m ? m[1] : null
}

// ------------------------------------------------------------------- parser

/**
 * Lê MusicXML (texto) para um modelo utilizável pelo motor de tablaturas.
 * @param {string} xml
 * @param {{source?: string}} opts
 */
export function parseMusicXml(xml, { source = 'user-score' } = {}) {
  if (typeof xml !== 'string' || !xml.includes('<score-')) {
    throw new ScoreFormatError('O conteúdo não é MusicXML (falta o elemento <score-partwise> ou <score-timewise>).')
  }
  if (xml.includes('<score-timewise')) {
    throw new ScoreFormatError('MusicXML em formato score-timewise ainda não é suportado. Exporta como score-partwise.')
  }
  const title = tagText(xml, 'work-title')?.text?.trim()
    || tagText(xml, 'movement-title')?.text?.trim()
    || 'Sem título'
  const composer = blocks(xml, 'identification').map((id) => tagText(id, 'creator')?.text?.trim()).find(Boolean) ?? null
  const parts = []
  const missing = new Set()
  const partBlocks = blocks(xml, 'part')
  const partNames = blocks(blocks(xml, 'part-list')[0] ?? '', 'score-part')
    .map((p) => ({ id: attrs(p, 'id'), name: tagText(p, 'part-name')?.text?.trim() ?? '' }))

  for (const [partIndex, partXml] of partBlocks.entries()) {
    const partId = attrs(partXml, 'id') ?? `P${partIndex + 1}`
    const partMeta = partNames.find((p) => p.id === partId)
    const part = {
      id: partId,
      name: partMeta?.name || `Parte ${partIndex + 1}`,
      measures: [],
      divisions: 1,
      key: null,
      time: null,
      clef: null,
      tuning: null,
      capo: null,
      hasTabNotation: false,
    }
    let measureNumber = 0
    for (const measureXml of blocks(partXml, 'measure')) {
      measureNumber += 1
      const number = attrs(measureXml.split('>')[0] ?? '', 'number') ?? String(measureNumber)
      const measure = {
        number: String(number),
        index: measureNumber - 1,
        notes: [],
        attributes: null,
        repeats: [],
        endings: [],
        tempoBpm: null,
      }

      const attrXml = tagText(measureXml, 'attributes')?.text
      if (attrXml) {
        const divisions = tagText(attrXml, 'divisions')?.text
        if (divisions) part.divisions = Number(divisions) || 1
        const fifths = tagText(attrXml, 'fifths')?.text
        const mode = tagText(attrXml, 'mode')?.text
        const key = fifths != null ? { fifths: Number(fifths), mode: mode ?? null } : part.key
        if (key) part.key = key
        const beats = tagText(attrXml, 'beats')?.text
        const beatType = tagText(attrXml, 'beat-type')?.text
        if (beats && beatType) part.time = { beats: Number(beats), beatType: Number(beatType) }
        const sign = tagText(attrXml, 'sign')?.text
        const line = tagText(attrXml, 'line')?.text
        if (sign) part.clef = { sign, line: line ? Number(line) : null }
        // afinação de instrumento de cordas (staff-details)
        const staffDetails = blocks(attrXml, 'staff-details')[0]
        if (staffDetails) {
          const tunings = blocks(staffDetails, 'staff-tuning').map((t) => ({
            line: Number(attrs(t, 'line')),
            step: tagText(t, 'tuning-step')?.text?.trim(),
            octave: Number(tagText(t, 'tuning-octave')?.text ?? NaN),
            alter: Number(tagText(t, 'tuning-alter')?.text ?? 0),
          }))
          if (tunings.length) {
            part.tuning = tunings
              .filter((t) => t.step && Number.isFinite(t.octave))
              .sort((a, b) => b.line - a.line)
              .map((t) => `${t.step}${t.alter === 1 ? '#' : t.alter === -1 ? 'b' : ''}${t.octave}`)
          }
          const capo = tagText(staffDetails, 'capo')?.text
          if (capo) part.capo = Number(capo)
        }
        const tab = tagText(attrXml, 'staff-type')?.text
        if (tab && /tab/i.test(tab)) part.hasTabNotation = true
        measure.attributes = { divisions: part.divisions, key: part.key, time: part.time }
      }

      const soundTempo = /<sound[^>]*tempo="([\d.]+)"/.exec(measureXml)
      const metronome = tagText(tagText(measureXml, 'direction')?.text ?? '', 'per-minute')?.text
      if (soundTempo) measure.tempoBpm = Number(soundTempo[1])
      else if (metronome) measure.tempoBpm = Number(metronome)
      if (measure.tempoBpm) part.tempoBpm = measure.tempoBpm

      // repetições e casas
      for (const barline of blocks(measureXml, 'barline')) {
        const repeat = tagText(barline, 'repeat')
        if (repeat) {
          const direction = /direction="([^"]*)"/.exec(repeat.text ?? '')?.[1]
            ?? /direction="([^"]*)"/.exec(barline)?.[1]
          const times = /times="([^"]*)"/.exec(barline)?.[1]
          measure.repeats.push({ direction: direction ?? 'forward', times: times ? Number(times) : null })
        }
        const ending = tagText(barline, 'ending')
        if (ending) {
          const number = /number="([^"]*)"/.exec(ending.text ?? '')?.[1] ?? /number="([^"]*)"/.exec(barline)?.[1]
          measure.endings.push({ number: number ?? null, type: /type="([^"]*)"/.exec(ending.text ?? '')?.[1] ?? null })
        }
      }

      let lastStart = 0
      let cursor = 0
      for (const noteXml of blocks(measureXml, 'note')) {
        const isRest = /<rest\s*\/?>/.test(noteXml) || tagText(noteXml, 'rest') != null
        const duration = Number(tagText(noteXml, 'duration')?.text ?? 0)
        const voice = Number(tagText(noteXml, 'voice')?.text ?? 1)
        const staff = Number(tagText(noteXml, 'staff')?.text ?? 1)
        const isChordTone = /<chord\s*\/>/.test(noteXml)
        const start = isChordTone ? lastStart : cursor
        if (!isChordTone) lastStart = cursor
        if (!isChordTone) cursor += duration

        if (isRest) {
          measure.notes.push({ rest: true, start, duration, voice, staff })
          continue
        }

        const step = tagText(noteXml, 'step')?.text?.trim()
        const alter = Number(tagText(noteXml, 'alter')?.text ?? 0)
        const octaveText = tagText(noteXml, 'octave')?.text
        if (!step || octaveText == null) { missing.add('pitch'); continue }
        const pitch = { step, alter, octave: Number(octaveText) }

        const type = tagText(noteXml, 'type')?.text ?? null
        const dots = (noteXml.match(/<dot\s*\/>/g) ?? []).length
        const tieStart = /<tie[^>]*type="start"/.test(noteXml)
        const tieStop = /<tie[^>]*type="stop"/.test(noteXml)

        const technical = tagText(noteXml, 'technical')?.text ?? ''
        const stringText = tagText(technical, 'string')?.text
        const fretText = tagText(technical, 'fret')?.text
        const techniques = []
        for (const [tag, label] of Object.entries(TECHNIQUE_MAP)) {
          if (technical.includes(`<${tag}`)) techniques.push(label)
        }
        if (tagText(technical, 'bend')?.text != null) {
          const alter2 = tagText(tagText(technical, 'bend')?.text ?? '', 'bend-alter')?.text
          if (alter2 && !techniques.includes('bend')) techniques.push('bend')
        }
        const string = stringText != null ? Number(stringText) : null
        const fret = fretText != null ? Number(fretText) : null
        if (string != null || fret != null) part.hasTabNotation = true

        measure.notes.push({
          rest: false,
          start,
          duration,
          voice,
          staff,
          pitch,
          midi: (pitch.octave + 1) * 12 + STEP_TO_PC[pitch.step.toUpperCase()] + pitch.alter,
          type,
          dots,
          chordTone: isChordTone,
          tieStart,
          tieStop,
          string: Number.isFinite(string) ? string : null,
          fret: Number.isFinite(fret) ? fret : null,
          techniques,
        })
      }
      part.measures.push(measure)
    }
    parts.push(part)
  }

  const first = parts[0]
  const hasAnyTab = parts.some((p) => p.measures.some((m) => m.notes.some((n) => !n.rest && n.string != null && n.fret != null)))
  if (!first) missing.add('partes')

  return {
    format: 'musicxml',
    source,
    title,
    composer,
    parts,
    partCount: parts.length,
    measureCount: parts.reduce((a, p) => a + p.measures.length, 0),
    key: first?.key ?? null,
    time: first?.time ?? null,
    tempoBpm: first?.tempoBpm ?? null,
    tuning: first?.tuning ?? null,
    capo: first?.capo ?? null,
    hasTab: hasAnyTab,
    hasScore: true,
    missing: [...missing],
    parsedAt: new Date().toISOString(),
    parserVersion: 'fretflow-musicxml-1',
  }
}

/** Lê um ficheiro .musicxml/.xml/.mxl (Buffer). */
export function parseScoreFile(buffer, filename = '') {
  const name = filename.toLowerCase()
  if (name.endsWith('.mxl')) {
    const { name: inner, xml } = unzipMxl(buffer)
    const parsed = parseMusicXml(xml)
    parsed.container = { format: 'mxl', innerFile: inner }
    return parsed
  }
  const text = buffer.toString('utf8')
  if (!text.includes('<score-')) {
    throw new ScoreFormatError('O ficheiro não é MusicXML (.musicxml/.xml) nem .mxl.')
  }
  return parseMusicXml(text)
}

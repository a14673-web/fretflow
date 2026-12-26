// FretFlow :: API do motor musical (acordes, progressões, tablaturas, ritmos).
//
// Fontes de tablatura/partitura: apenas ficheiros do próprio utilizador
// (content_files, kind musicxml) ou arranjos gerados — sempre rotulados.

import { Router } from 'express'
import express from 'express'
import { q, adminPool } from '../db.js'
import { wrap, str, int, uuid, notFound, bad, ApiError, enumValue } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'
import { TUNINGS } from '../../../shared/music.mjs'
import {
  getChord, listChords, libraryStats, ensureChordLibrary, syncChordLibrary, LIBRARY_VERSION,
} from '../services/music/library.js'
import { progressionFromSong, progressionFromAnalysis, progressionToChordBars, transposeChord } from '../services/music/progression.js'
import { tabFromScore, tabFromProgression } from '../services/music/tab.js'
import { parseScoreFile, ScoreFormatError } from '../services/music/musicxml.js'

const router = Router()
const MAX_SCORE_BYTES = 4 * 1024 * 1024
const rawScore = express.raw({ type: ['application/xml', 'text/xml', 'application/octet-stream', 'application/vnd.recordare.musicxml', 'application/zip'], limit: MAX_SCORE_BYTES })

const tuningParam = (value) => {
  const tuning = String(value ?? 'standard')
  if (!TUNINGS[tuning]) throw bad(`Afinação desconhecida: ${tuning}. Opções: ${Object.keys(TUNINGS).join(', ')}.`)
  return tuning
}

// ------------------------------------------------------------------ acordes
router.get('/chords', wrap(async (req, res) => {
  const data = await listChords({
    search: str(req.query.search, 'Pesquisa', { max: 60 }) ?? undefined,
    quality: str(req.query.quality, 'Qualidade', { max: 20 }) ?? undefined,
    root: str(req.query.root, 'Fundamental', { max: 3 }) ?? undefined,
    category: str(req.query.category, 'Categoria', { max: 40 }) ?? undefined,
    limit: int(req.query.limit, 'Limite', { min: 1, max: 400, fallback: 240 }),
    offset: int(req.query.offset, 'Offset', { min: 0, max: 5000, fallback: 0 }),
    tuning: tuningParam(req.query.tuning),
    capo: int(req.query.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }),
  })
  res.json({ ...data, library: LIBRARY_VERSION, tunings: Object.entries(TUNINGS).map(([id, t]) => ({ id, name: t.name })) })
}))

router.get('/chords/:symbol', wrap(async (req, res) => {
  const symbol = String(req.params.symbol).slice(0, 24)
  const chord = await getChord(symbol, {
    tuning: tuningParam(req.query.tuning),
    capo: int(req.query.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }),
    preferFlats: req.query.flats === 'true',
  })
  if (!chord) throw notFound(`Acorde «${symbol}» não existe na biblioteca.`)
  res.json({ chord })
}))

router.get('/library', wrap(async (_req, res) => {
  res.json({ library: await libraryStats(), qualities: await adminPool.query(
    `SELECT quality, count(*)::int AS n FROM chords GROUP BY quality ORDER BY quality`,
  ).then((r) => r.rows) })
}))

// ------------------------------------------------------------------ ritmos
function rhythmRows(rows) {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    subdivision: row.subdivision,
    beatsPerBar: row.beats_per_bar,
    pattern: row.pattern,
    difficulty: row.difficulty,
    basis: row.basis,
    basisLabel: row.basis === 'verified-source'
      ? 'Batida verificada na fonte'
      : 'Sugestão de acompanhamento do FretFlow',
    origin: row.origin,
    source: row.source_id ? { id: row.source_id, label: row.source_label, license: row.source_license } : null,
  }))
}

router.get('/rhythms', wrap(async (_req, res) => {
  const { rows } = await adminPool.query(
    `SELECT r.*, s.label AS source_label, s.license AS source_license
       FROM rhythm_patterns r LEFT JOIN sources s ON s.id = r.source_id
      ORDER BY r.difficulty, r.name`)
  res.json({
    rhythms: rhythmRows(rows),
    note: 'Os padrões são sugestões didáticas do FretFlow. Só um padrão ligado a uma fonte com licença é apresentado como verificado.',
  })
}))

router.get('/rhythms/:id', wrap(async (req, res) => {
  const { rows } = await adminPool.query(
    `SELECT r.*, s.label AS source_label, s.license AS source_license
       FROM rhythm_patterns r LEFT JOIN sources s ON s.id = r.source_id WHERE r.id = $1`, [String(req.params.id)])
  if (!rows.length) throw notFound('Padrão de ritmo não encontrado.')
  res.json({ rhythm: rhythmRows(rows)[0] })
}))

async function rhythmById(id) {
  if (!id) return null
  const { rows } = await adminPool.query('SELECT * FROM rhythm_patterns WHERE id = $1', [String(id)])
  return rows[0] ?? null
}

// -------------------------------------------------------------- progressões
router.get('/progressions/song/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id, 'songId')
  const progression = await progressionFromSong(req.userId, id, {
    transpose: int(req.query.transpose, 'Transposição', { min: -11, max: 11, fallback: 0 }),
    tuning: tuningParam(req.query.tuning),
    capo: int(req.query.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }),
  })
  if (!progression) throw notFound('Música não encontrada.')
  res.json({ progression })
}))

router.get('/progressions/analysis/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id, 'analysisId')
  const progression = await progressionFromAnalysis(req.userId, id, {
    transpose: int(req.query.transpose, 'Transposição', { min: -11, max: 11, fallback: 0 }),
    tuning: tuningParam(req.query.tuning),
    capo: int(req.query.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }),
  })
  if (!progression) throw notFound('Análise não encontrada.')
  res.json({ progression })
}))

/** Transpõe uma lista de acordes sem tocar em dados guardados. */
router.post('/progressions/transpose', wrap(async (req, res) => {
  const chords = Array.isArray(req.body?.chords) ? req.body.chords.slice(0, 128).map((c) => String(c).slice(0, 24)) : []
  if (!chords.length) throw bad('Indica os acordes (campo chords).')
  const semitones = int(req.body?.semitones, 'Semitons', { min: -11, max: 11, fallback: 0 })
  const preferFlats = req.body?.flats === true
  res.json({
    semitones,
    chords: chords.map((chord) => ({ from: chord, to: transposeChord(chord, semitones, { preferFlats }) })),
  })
}))

// --------------------------------------------------------------- tablaturas
/** Arranjo sugerido a partir de acordes (sem ficheiro). */
router.post('/tabs/suggested', wrap(async (req, res) => {
  const body = req.body ?? {}
  const tuning = tuningParam(body.tuning)
  const capo = int(body.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 })
  const rhythm = await rhythmById(body.rhythmId)

  let chords = []
  let title = str(body.title, 'Título', { max: 120 }) ?? 'Arranjo sugerido'
  let bpm = int(body.bpm, 'BPM', { min: 30, max: 300, fallback: null }) ?? null
  let time = { beats: 4, beatType: 4 }
  let source = 'manual'

  if (body.analysisId) {
    const progression = await progressionFromAnalysis(req.userId, uuid(body.analysisId, 'analysisId'), { tuning, capo })
    if (!progression) throw notFound('Análise não encontrada.')
    chords = progressionToChordBars(progression)
    title = `Arranjo de ${progression.title} (a partir da análise)`
    bpm = bpm ?? progression.bpm
    time = progression.time
    source = 'analysis'
  } else if (body.songId) {
    const progression = await progressionFromSong(req.userId, uuid(body.songId, 'songId'), { tuning, capo })
    if (!progression) throw notFound('Música não encontrada.')
    chords = progressionToChordBars(progression)
    title = `Arranjo de ${progression.title}`
    bpm = bpm ?? progression.bpm
    time = progression.time
    source = 'song'
  } else {
    const list = Array.isArray(body.chords) ? body.chords.slice(0, 64) : []
    chords = list.map((entry) => (typeof entry === 'string'
      ? { chord: entry, bars: 1 }
      : { chord: String(entry?.chord ?? ''), bars: Math.max(1, Math.min(16, Number(entry?.bars) || 1)) }))
    source = 'manual'
  }
  if (!chords.length) throw bad('Sem acordes para arranjar.')

  const tab = await tabFromProgression(
    { title, chords, bpm, time, source },
    { pattern: rhythm, tuning, capo, voicingIndex: int(body.voicingIndex, 'Posição', { min: 0, max: 8, fallback: 0 }) },
  )
  res.json({ tab })
}))

// --------------------------------------------------------------- partituras
router.get('/scores', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    `SELECT id, name, kind, byte_size, fidelity, has_tab, has_score, score_meta, created_at
       FROM content_files WHERE user_id = $1 AND kind = 'musicxml'
      ORDER BY created_at DESC LIMIT 50`, [req.userId])
  res.json({ scores: rows })
}))

router.post('/scores', rawScore, wrap(async (req, res) => {
  const buffer = Buffer.isBuffer(req.body) ? req.body : null
  if (!buffer || !buffer.length) throw bad('Envia o ficheiro MusicXML ou MXL (application/octet-stream).')
  if (buffer.length > MAX_SCORE_BYTES) throw new ApiError(413, 'Ficheiro demasiado grande (máximo 4 MB).')
  const filename = str(req.query.filename, 'Nome do ficheiro', { max: 200 }) ?? 'partitura.musicxml'

  let parsed
  try {
    parsed = parseScoreFile(buffer, filename)
  } catch (err) {
    if (err instanceof ScoreFormatError) throw new ApiError(415, err.message)
    throw err
  }
  parsed.filename = filename

  const tabSummary = (() => {
    try {
      const tab = tabFromScore(parsed)
      return {
        basis: tab.basis,
        basisLabel: tab.basisLabel,
        bars: tab.barCount,
        hasTab: tab.source.hasTab,
        tuning: tab.tuning,
        repeats: tab.repeats,
        limitations: tab.limitations,
      }
    } catch { return null }
  })()

  const songId = req.query.songId ? uuid(req.query.songId, 'songId') : null
  const { rows } = await q(req.userId,
    `INSERT INTO content_files (user_id, song_id, name, kind, mime_type, byte_size, data, json_content,
        fidelity, score_meta, has_tab, has_score)
     VALUES ($1,$2,$3,'musicxml',$4,$5,$6,$7::jsonb,'imported',$8::jsonb,$9,$10)
     RETURNING id, name, kind, byte_size, has_tab, has_score, score_meta, created_at`,
    [req.userId, songId, filename,
      filename.toLowerCase().endsWith('.mxl') ? 'application/vnd.recordare.musicxml' : 'application/vnd.recordare.musicxml+xml',
      buffer.length, buffer, JSON.stringify(parsed), JSON.stringify({
        title: parsed.title, composer: parsed.composer, parts: parsed.partCount,
        measures: parsed.measureCount, key: parsed.key, time: parsed.time,
        tuning: parsed.tuning, tempoBpm: parsed.tempoBpm, hasTab: parsed.hasTab,
        parserVersion: parsed.parserVersion, tab: tabSummary,
      }), Boolean(parsed.hasTab), true])
  await logEvent(req.userId, 'score.imported', {
    entityType: 'file', entityId: rows[0].id,
    label: `Partitura importada: ${parsed.title}`,
    payload: { parts: parsed.partCount, measures: parsed.measureCount, hasTab: parsed.hasTab },
  })
  res.status(201).json({ score: rows[0], parsed: summariseParsed(parsed), tab: tabSummary })
}))

function summariseParsed(parsed) {
  return {
    title: parsed.title,
    composer: parsed.composer,
    parts: parsed.partCount,
    measures: parsed.measureCount,
    key: parsed.key,
    time: parsed.time,
    tempoBpm: parsed.tempoBpm,
    tuning: parsed.tuning,
    capo: parsed.capo,
    hasTab: parsed.hasTab,
    missing: parsed.missing,
    parserVersion: parsed.parserVersion,
  }
}

router.get('/scores/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId,
    `SELECT id, name, kind, byte_size, has_tab, has_score, score_meta, json_content, created_at
       FROM content_files WHERE id = $1 AND user_id = $2 AND kind = 'musicxml'`, [id, req.userId])
  if (!rows.length) throw notFound('Partitura não encontrada.')
  res.json({
    score: { ...rows[0], json_content: undefined },
    parsed: rows[0].json_content ? summariseParsed(rows[0].json_content) : null,
    scoreMeta: rows[0].score_meta,
  })
}))

/** MusicXML original, para o OpenSheetMusicDisplay desenhar a notação. */
router.get('/scores/:id/xml', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId,
    `SELECT name, data FROM content_files WHERE id = $1 AND user_id = $2 AND kind = 'musicxml'`,
    [id, req.userId])
  if (!rows.length || !rows[0].data) throw notFound('Partitura não encontrada.')
  res.setHeader('Content-Type', 'application/vnd.recordare.musicxml+xml; charset=utf-8')
  res.setHeader('Cache-Control', 'private, max-age=120')
  // .mxl chega em ZIP: descomprime-se para devolver XML puro
  const buffer = rows[0].data
  if (rows[0].name.toLowerCase().endsWith('.mxl')) {
    const { unzipMxl } = await import('../services/music/musicxml.js')
    try {
      res.send(unzipMxl(buffer).xml)
      return
    } catch {
      throw new ApiError(422, 'Não foi possível extrair o MusicXML deste .mxl.')
    }
  }
  res.send(buffer.toString('utf8'))
}))

/** Tablatura de uma partitura já carregada. */
router.get('/scores/:id/tab', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId,
    `SELECT id, name, json_content FROM content_files
      WHERE id = $1 AND user_id = $2 AND kind = 'musicxml'`, [id, req.userId])
  if (!rows.length) throw notFound('Partitura não encontrada.')
  const parsed = rows[0].json_content
  if (!parsed) throw new ApiError(409, 'Esta partitura ainda não foi lida pelo motor.')
  const tab = tabFromScore(parsed, {
    tuning: req.query.tuning ? tuningParam(req.query.tuning) : null,
    capo: req.query.capo != null ? int(req.query.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }) : null,
  })
  tab.filename = rows[0].name
  res.json({ tab })
}))

router.delete('/scores/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const del = await q(req.userId,
    `DELETE FROM content_files WHERE id = $1 AND user_id = $2 AND kind = 'musicxml' RETURNING id`,
    [id, req.userId])
  if (!del.rowCount) throw notFound('Partitura não encontrada.')
  res.json({ ok: true })
}))

// ------------------------------------------------------------ prática/estado
router.get('/practice-settings/:scope/:scopeId', wrap(async (req, res) => {
  const scope = enumValue(req.params.scope, ['song', 'analysis', 'progression'], 'Âmbito')
  const { rows } = await q(req.userId,
    'SELECT * FROM practice_settings WHERE user_id = $1 AND scope = $2 AND scope_id = $3',
    [req.userId, scope, String(req.params.scopeId).slice(0, 80)])
  res.json({ settings: rows[0] ?? null })
}))

router.put('/practice-settings/:scope/:scopeId', wrap(async (req, res) => {
  const scope = enumValue(req.params.scope, ['song', 'analysis', 'progression'], 'Âmbito')
  const scopeId = String(req.params.scopeId).slice(0, 80)
  const b = req.body ?? {}
  const rhythmId = b.rhythmId ? String(b.rhythmId) : null
  if (rhythmId && !(await rhythmById(rhythmId))) throw bad('Padrão de ritmo desconhecido.')
  const { rows } = await q(req.userId,
    `INSERT INTO practice_settings (user_id, scope, scope_id, bpm, transpose, tuning, capo, section,
        loop_section, count_in_bars, rhythm_id, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())
     ON CONFLICT (user_id, scope, scope_id) DO UPDATE SET
       bpm = EXCLUDED.bpm, transpose = EXCLUDED.transpose, tuning = EXCLUDED.tuning, capo = EXCLUDED.capo,
       section = EXCLUDED.section, loop_section = EXCLUDED.loop_section,
       count_in_bars = EXCLUDED.count_in_bars, rhythm_id = EXCLUDED.rhythm_id, updated_at = now()
     RETURNING *`,
    [req.userId, scope, scopeId,
      int(b.bpm, 'BPM', { min: 30, max: 300, fallback: null }),
      int(b.transpose, 'Transposição', { min: -11, max: 11, fallback: 0 }) ?? 0,
      tuningParam(b.tuning),
      int(b.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }) ?? 0,
      str(b.section, 'Secção', { max: 40 }),
      b.loopSection === true,
      int(b.countInBars, 'Contagem', { min: 0, max: 4, fallback: 1 }) ?? 1,
      rhythmId])
  res.json({ settings: rows[0] })
}))

/** Reconstrução da biblioteca (idempotente) — usada no arranque e nos testes. */
export async function ensureLibrary() {
  const stats = await libraryStats()
  if (stats.chords >= 228 && stats.valid_voicings > 0 && stats.chords_with_valid >= 228) return { skipped: true, ...stats }
  const result = await syncChordLibrary({ log: (line) => console.log('[biblioteca]', line) })
  return { skipped: false, ...result, ...(await libraryStats()) }
}

export { ensureChordLibrary, syncChordLibrary }
export default router

// Análise de áudio: enviar, acompanhar, rever e reaproveitar.
//
// O áudio só pode vir do utilizador (ficheiro que escolheu). Não há descarga de
// plataformas, não há extração de áudio de leitores incorporados e nada é
// guardado em disco: as amostras vivem em memória durante o trabalho.

import { Router } from 'express'
import express from 'express'
import { q } from '../db.js'
import { wrap, str, int, uuid, enumValue, bad, notFound, ApiError } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'
import { parseWav, pcmFromInt16, AudioFormatError } from '../services/audio/wav.js'
import { ENGINE_VERSION, LIMITS, DEFAULT_PARAMS } from '../services/audio/engine.js'
import { analysisKey, enqueueAnalysis, cancelAnalysis, queueState, dailyCount, MAX_PER_DAY } from '../services/audio/queue.js'
import { fingeringsFor } from '../services/audio/fingerings.js'

const router = Router()
const MAX_BYTES = LIMITS.maxBytes
const MBID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const rawBody = express.raw({
  type: ['application/octet-stream', 'audio/*', 'application/x-pcm'],
  limit: MAX_BYTES,
})

function decodeUpload(req) {
  const body = req.body
  if (Buffer.isBuffer(body) && body.length) return body
  if (typeof body?.dataBase64 === 'string') {
    const buf = Buffer.from(body.dataBase64, 'base64')
    if (!buf.length) throw bad('O ficheiro está vazio.')
    return buf
  }
  throw bad('É necessário enviar o áudio (application/octet-stream ou dataBase64).')
}

function jobView(row, result = null) {
  return {
    id: row.id,
    status: row.status,
    progress: row.progress ?? 0,
    stage: row.stage ?? null,
    error: row.error ?? null,
    engine: row.engine ?? row.provider,
    targetKind: row.target_kind,
    targetId: row.target_id,
    audio: row.audio_meta ?? {},
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    reviewedAt: row.reviewed_at ?? null,
    basis: result?.basis ?? 'estimated-analysis',
    result: result ? {
      key: {
        name: result.key_name,
        confidence: result.confidence?.key ?? null,
        confidenceScore: result.key_confidence != null ? Number(result.key_confidence) : null,
        margin: result.key_margin != null ? Number(result.key_margin) : null,
        candidates: result.key_candidates ?? [],
        basis: 'estimated-analysis',
      },
      tempo: {
        bpm: result.bpm != null ? Number(result.bpm) : null,
        confidence: result.confidence?.tempo ?? null,
        meter: result.meter,
        meterInfo: result.tempo_map?.meter ?? null,
        beats: result.beats ?? [],
        changes: result.tempo_map?.changes ?? [],
        segments: result.tempo_map?.segments ?? [],
        basis: 'estimated-analysis',
      },
      chords: result.chords ?? [],
      sections: result.sections ?? [],
      suggestions: result.sections_meta?.suggestions ?? [],
      confidence: result.confidence ?? {},
      limitations: result.limitations ?? [],
      method: result.method,
      engineVersion: result.engine_version,
      basis: result.basis ?? 'estimated-analysis',
      userCorrected: result.user_corrected ?? null,
      reviewed: result.reviewed ?? null,
      createdAt: result.created_at,
    } : null,
  }
}

// ------------------------------------------------------------------ estado
router.get('/status', wrap(async (_req, res) => {
  res.json({
    engine: ENGINE_VERSION,
    queue: queueState(),
    limits: {
      maxBytes: MAX_BYTES,
      maxDurationSec: LIMITS.maxDurationSec,
      minDurationSec: LIMITS.minDurationSec,
      perDay: MAX_PER_DAY,
    },
    params: DEFAULT_PARAMS,
    audioSources: [
      { id: 'user-upload', label: 'Ficheiro enviado por ti', allowed: true,
        note: 'WAV (PCM/float) ou qualquer formato que o teu navegador consiga descodificar.' },
      { id: 'platform-download', label: 'Descarga de plataformas (YouTube, streaming)', allowed: false,
        reason: 'Não é feito: sem autorização de processamento não há análise.' },
    ],
  })
}))

// ------------------------------------------------------------------ enviar
router.post('/jobs', rawBody, wrap(async (req, res) => {
  const buffer = decodeUpload(req)
  if (buffer.length > MAX_BYTES) throw new ApiError(413, `Áudio demasiado grande (máximo ${Math.round(MAX_BYTES / 1024 / 1024)} MB).`)

  const format = String(req.query.format ?? (buffer.slice(0, 4).toString('latin1') === 'RIFF' ? 'wav' : 'pcm16'))
  const sampleRate = int(req.query.sampleRate, 'Taxa de amostragem', { min: 8000, max: 192000, fallback: 22050 })
  const channels = int(req.query.channels, 'Canais', { min: 1, max: 2, fallback: 1 })
  const filename = str(req.query.filename, 'Nome do ficheiro', { max: 200 }) ?? 'audio'
  const targetId = str(req.query.targetId, 'Alvo', { max: 80 })
  const songId = str(req.query.songId, 'Música', { max: 40 })
  const targetKind = enumValue(req.query.targetKind, ['user-file', 'recording', 'work'], 'Tipo de alvo', 'user-file')

  let audio
  try {
    audio = format === 'wav' ? parseWav(buffer) : pcmFromInt16(buffer, sampleRate, channels)
  } catch (err) {
    if (err instanceof AudioFormatError) throw new ApiError(415, err.message)
    throw err
  }
  const durationSec = audio.samples.length / audio.sampleRate
  if (durationSec < LIMITS.minDurationSec) {
    throw new ApiError(422, `Áudio demasiado curto (${durationSec.toFixed(1)} s). Mínimo: ${LIMITS.minDurationSec} s.`)
  }
  if (durationSec > LIMITS.maxDurationSec) {
    throw new ApiError(422, `Áudio demasiado longo (${(durationSec / 60).toFixed(1)} min). Máximo: ${LIMITS.maxDurationSec / 60} min.`)
  }

  if (songId) {
    const s = await q(req.userId, 'SELECT 1 FROM songs WHERE id = $1 AND user_id = $2', [uuid(songId, 'songId'), req.userId])
    if (!s.rowCount) throw notFound('Música não encontrada.')
  }
  if (targetId && targetKind === 'recording' && !MBID_RE.test(targetId)) {
    throw bad('Identificador de gravação inválido.')
  }

  const key = analysisKey(buffer)
  // Reutilização: se já existe análise válida para este áudio, não se repete.
  const existing = await q(req.userId,
    `SELECT * FROM analysis_jobs WHERE user_id = $1 AND analysis_key = $2 AND status = 'done'
      ORDER BY finished_at DESC LIMIT 1`, [req.userId, key])
  if (existing.rowCount) {
    const result = await q(req.userId, 'SELECT * FROM analysis_results WHERE job_id = $1', [existing.rows[0].id])
    await logEvent(req.userId, 'analysis.reused', {
      entityType: 'analysis', entityId: existing.rows[0].id,
      label: 'Análise reaproveitada (o mesmo áudio já tinha sido analisado)',
    })
    return res.json({ reused: true, job: jobView(existing.rows[0], result.rows[0] ?? null) })
  }

  const today = await dailyCount(req.userId)
  if (today >= MAX_PER_DAY) {
    throw new ApiError(429, `Atingiste o limite de ${MAX_PER_DAY} análises nas últimas 24 horas.`)
  }

  const { rows } = await q(req.userId,
    `INSERT INTO analysis_jobs (user_id, target_kind, target_id, provider, engine, status, stage,
        analysis_key, audio_meta, progress, updated_at)
     VALUES ($1,$2,$3,'fretflow-audio',$4,'queued','em fila',$5,$6::jsonb,0,now())
     RETURNING *`,
    [req.userId, targetKind, targetId ?? songId ?? null, ENGINE_VERSION, key,
      JSON.stringify({
        filename, format: audio.codec, sampleRate: audio.sampleRate, sourceSampleRate: audio.sampleRate,
        channels: audio.channels, durationSec: Math.round(durationSec * 100) / 100, byteSize: buffer.length,
        stored: false,
      })])

  await enqueueAnalysis({ jobId: rows[0].id, audio })
  await logEvent(req.userId, 'analysis.created', {
    entityType: 'analysis', entityId: rows[0].id,
    label: `Análise de áudio iniciada (${durationSec.toFixed(0)} s)`,
    payload: { filename, durationSec: Math.round(durationSec) },
  })
  res.status(202).json({ reused: false, job: jobView(rows[0]) })
}))

// ------------------------------------------------------------------ listar
router.get('/jobs', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    `SELECT j.*, r.bpm, r.key_name, r.meter
       FROM analysis_jobs j LEFT JOIN analysis_results r ON r.job_id = j.id
      WHERE j.user_id = $1 ORDER BY j.created_at DESC LIMIT 25`, [req.userId])
  res.json({ jobs: rows.map((r) => ({
    ...jobView(r), summary: r.bpm || r.key_name
      ? { bpm: r.bpm ? Number(r.bpm) : null, key: r.key_name, meter: r.meter }
      : null,
  })) })
}))

// ------------------------------------------------------------------ ver
router.get('/jobs/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId, 'SELECT * FROM analysis_jobs WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rows.length) throw notFound('Análise não encontrada.')
  const result = await q(req.userId, 'SELECT * FROM analysis_results WHERE job_id = $1', [id])
  res.json({ job: jobView(rows[0], result.rows[0] ?? null), queue: queueState() })
}))

// ------------------------------------------------------------------ cancelar
router.post('/jobs/:id/cancel', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId, 'SELECT id, status FROM analysis_jobs WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rows.length) throw notFound('Análise não encontrada.')
  if (!['queued', 'running'].includes(rows[0].status)) throw new ApiError(409, 'Esta análise já terminou.')
  await cancelAnalysis(id)
  res.json({ ok: true })
}))

// ------------------------------------------------------------------ revisão
router.post('/jobs/:id/review', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId, 'SELECT * FROM analysis_jobs WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rows.length) throw notFound('Análise não encontrada.')
  const b = req.body ?? {}
  const chords = Array.isArray(b.chords) ? b.chords.slice(0, 500).map((c) => ({
    start: Number(c.start) || 0,
    end: Number(c.end) || 0,
    chord: String(c.chord ?? '').slice(0, 12),
    basis: 'user-reviewed',
  })) : null
  const reviewed = {
    chords,
    keyName: str(b.keyName, 'Tonalidade', { max: 20 }) ?? null,
    bpm: int(b.bpm, 'BPM', { min: 20, max: 320 }) ?? null,
    meter: str(b.meter, 'Compasso', { max: 8 }) ?? null,
    note: str(b.note, 'Nota', { max: 500 }) ?? null,
    at: new Date().toISOString(),
  }
  const result = await q(req.userId, 'SELECT job_id FROM analysis_results WHERE job_id = $1', [id])
  if (!result.rowCount) throw new ApiError(409, 'Ainda não há resultado para rever.')
  await q(req.userId,
    `UPDATE analysis_results
        SET user_corrected = $2::jsonb, reviewed = $2::jsonb, basis = 'user-reviewed'
      WHERE job_id = $1`, [id, JSON.stringify(reviewed)])
  await q(req.userId, 'UPDATE analysis_jobs SET reviewed_at = now(), updated_at = now() WHERE id = $1', [id])
  await logEvent(req.userId, 'analysis.reviewed', {
    entityType: 'analysis', entityId: id, label: 'Análise revista por ti',
  })
  const fresh = await q(req.userId, 'SELECT * FROM analysis_jobs WHERE id = $1', [id])
  const resultRow = await q(req.userId, 'SELECT * FROM analysis_results WHERE job_id = $1', [id])
  res.json({ job: jobView(fresh.rows[0], resultRow.rows[0] ?? null) })
}))

// ------------------------------------------------------------------ apagar
router.delete('/jobs/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const del = await q(req.userId, 'DELETE FROM analysis_jobs WHERE id = $1 AND user_id = $2 RETURNING id', [id, req.userId])
  if (!del.rowCount) throw notFound('Análise não encontrada.')
  await cancelAnalysis(id).catch(() => {})
  res.json({ ok: true })
}))

// ------------------------------------------------------------------ posições
router.get('/fingerings', wrap(async (req, res) => {
  const names = String(req.query.chords ?? '')
    .split(',').map((c) => c.trim()).filter(Boolean).slice(0, 24)
  if (!names.length) throw bad('Indica pelo menos um acorde (parâmetro chords).')
  const capo = Math.max(0, Math.min(12, Number(req.query.capo) || 0))
  const tuning = String(req.query.tuning ?? 'standard')
  res.json(await fingeringsFor(names, { capo, tuning }))
}))

export default router

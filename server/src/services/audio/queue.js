// Fila de análise: PostgreSQL guarda o estado, a memória guarda o áudio.
//
// O áudio nunca é escrito na base de dados: vive apenas na memória do processo
// enquanto a tarefa corre e é libertado no fim. A chave de cache
// (sha256 do áudio + versão do motor + parâmetros) garante que o mesmo ficheiro
// não é analisado duas vezes.

import { Worker } from 'node:worker_threads'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { adminPool } from '../../db.js'
import { ENGINE_VERSION, DEFAULT_PARAMS } from './engine.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORKER_FILE = path.join(__dirname, 'worker.js')

const MAX_QUEUE = 4
const MAX_PER_DAY = 40

const pending = new Map() // jobId -> audio descodificado (só em memória)
const queue = []
let running = null          // { jobId, worker }
let progressTimer = null

export function analysisKey(buffer, params = {}) {
  const hash = crypto.createHash('sha256')
  hash.update(Buffer.from(buffer))
  hash.update(`|${ENGINE_VERSION}|${JSON.stringify({ ...DEFAULT_PARAMS, ...params })}`)
  return hash.digest('hex')
}

export function queueState() {
  return {
    running: running ? running.jobId : null,
    queued: queue.length,
    maxQueue: MAX_QUEUE,
    engine: ENGINE_VERSION,
  }
}

async function setProgress(jobId, progress, stage) {
  await adminPool.query(
    `UPDATE analysis_jobs SET progress = $2, stage = $3, updated_at = now()
      WHERE id = $1 AND status = 'running'`,
    [jobId, Math.max(0, Math.min(99, Math.round(progress))), stage],
  ).catch(() => {})
}

async function saveResult(jobId, result) {
  const client = await adminPool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `INSERT INTO analysis_results (job_id, bpm, bpm_confidence, key_name, key_confidence, key_margin,
          meter, chords, sections, method, engine_version, beats, tempo_map, key_candidates,
          confidence, sections_meta, limitations, basis)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18)
       ON CONFLICT (job_id) DO UPDATE SET
         bpm = EXCLUDED.bpm, bpm_confidence = EXCLUDED.bpm_confidence, key_name = EXCLUDED.key_name,
         key_confidence = EXCLUDED.key_confidence, key_margin = EXCLUDED.key_margin, meter = EXCLUDED.meter,
         chords = EXCLUDED.chords, sections = EXCLUDED.sections, method = EXCLUDED.method,
         engine_version = EXCLUDED.engine_version, beats = EXCLUDED.beats, tempo_map = EXCLUDED.tempo_map,
         key_candidates = EXCLUDED.key_candidates, confidence = EXCLUDED.confidence,
         sections_meta = EXCLUDED.sections_meta, limitations = EXCLUDED.limitations, basis = EXCLUDED.basis,
         created_at = now()`,
      [
        jobId,
        result.tempo.bpm ?? null,
        result.tempo.confidenceScore ?? null,
        result.key.name,
        result.key.confidenceScore ?? null,
        result.key.margin ?? null,
        result.tempo.meter?.name ?? null,
        JSON.stringify(result.chords ?? []),
        JSON.stringify(result.sections ?? []),
        'fretflow-audio-dsp',
        ENGINE_VERSION,
        JSON.stringify(result.tempo.beats ?? []),
        JSON.stringify({ changes: result.tempo.changes ?? [], segments: result.tempo.segments ?? [], meter: result.tempo.meter ?? null }),
        JSON.stringify(result.key.alternatives ?? []),
        JSON.stringify({
          key: result.key.confidence, tempo: result.tempo.confidence,
          meter: result.tempo.meter?.confidence, chords: result.chordsSummary?.confidence,
          averageChordScore: result.chordsSummary?.averageConfidenceScore ?? null,
        }),
        JSON.stringify({ items: result.sections ?? [], suggestions: result.suggestions ?? [] }),
        result.limitations ?? [],
        result.basis ?? 'estimated-analysis',
      ],
    )
    await client.query(
      `UPDATE analysis_jobs
          SET status = 'done', progress = 100, stage = 'concluído', error = NULL,
              finished_at = now(), updated_at = now()
        WHERE id = $1`,
      [jobId],
    )
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

async function fail(jobId, message) {
  await adminPool.query(
    `UPDATE analysis_jobs SET status = 'failed', error = $2, stage = 'falhou',
       finished_at = now(), updated_at = now()
     WHERE id = $1`,
    [jobId, String(message).slice(0, 500)],
  ).catch(() => {})
}

function pump() {
  if (running || queue.length === 0) return
  const jobId = queue.shift()
  const audio = pending.get(jobId)
  if (!audio) { void pump(); return }

  const worker = new Worker(WORKER_FILE, {
    workerData: { jobId, audio, params: {} },
    transferList: [audio.samples.buffer],
  })
  running = { jobId, worker, startedAt: Date.now() }
  pending.delete(jobId)

  let lastSaved = 0
  worker.on('message', async (msg) => {
    if (msg.type === 'progress') {
      const now = Date.now()
      if (now - lastSaved > 400) {
        lastSaved = now
        await setProgress(jobId, msg.progress, msg.stage)
      }
      return
    }
    if (msg.type === 'done') {
      try {
        await saveResult(jobId, msg.result)
      } catch (err) {
        await fail(jobId, `Falha ao guardar o resultado: ${err.message}`)
      }
    } else if (msg.type === 'error') {
      await fail(jobId, msg.message)
    }
  })
  worker.on('error', async (err) => { await fail(jobId, err?.message ?? 'Erro no motor de análise.') })
  worker.on('exit', () => {
    if (progressTimer) { clearInterval(progressTimer); progressTimer = null }
    running = null
    setTimeout(pump, 50)
  })
}

/** Junta uma análise à fila. O áudio fica só em memória. */
export async function enqueueAnalysis({ jobId, audio }) {
  if (queue.length >= MAX_QUEUE) {
    const err = new Error('A fila de análise está cheia. Tenta novamente dentro de instantes.')
    err.status = 429
    throw err
  }
  pending.set(jobId, audio)
  queue.push(jobId)
  await adminPool.query(
    `UPDATE analysis_jobs SET status = 'queued', stage = 'em fila', progress = 0, updated_at = now() WHERE id = $1`,
    [jobId],
  )
  pump()
  return { position: queue.length, state: queueState() }
}

export async function cancelAnalysis(jobId) {
  const idx = queue.indexOf(jobId)
  if (idx >= 0) queue.splice(idx, 1)
  pending.delete(jobId)
  if (running?.jobId === jobId) {
    running.worker.terminate().catch(() => {})
    running = null
  }
  await adminPool.query(
    `UPDATE analysis_jobs SET status = 'cancelled', stage = 'cancelado', finished_at = now(), updated_at = now()
      WHERE id = $1 AND status IN ('queued', 'running')`,
    [jobId],
  ).catch(() => {})
  setTimeout(pump, 50)
}

export async function dailyCount(userId) {
  const { rows } = await adminPool.query(
    `SELECT count(*)::int AS n FROM analysis_jobs WHERE user_id = $1 AND created_at > now() - interval '1 day'`,
    [userId],
  )
  return rows[0]?.n ?? 0
}

export { MAX_PER_DAY }

/**
 * Ao arrancar: tarefas que ficaram a meio (reinício do processo) não têm áudio
 * em memória. Diz-se isso em vez de as deixar penduradas para sempre.
 */
export async function recoverStale() {
  const { rowCount } = await adminPool.query(
    `UPDATE analysis_jobs
        SET status = 'failed', stage = 'interrompido',
            error = 'O servidor reiniciou durante a análise. Envia o áudio novamente.',
            finished_at = now(), updated_at = now()
      WHERE status IN ('queued', 'running')`,
  )
  return rowCount
}

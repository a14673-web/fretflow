// Music Data Discovery Service.
//
// Quando o utilizador abre uma música, este serviço responde a uma pergunta simples:
// «o que é que já sabemos, o que é que falta, e quem é que pode ir buscar o que falta?»
//
// Ordem: dados guardados → resultados de procuras anteriores → fontes externas →
// lista do que falta → encaminhamento para análise → guardar com proveniência.
// Nunca inventa: cada peça tem fonte, confiança e estado.

import { adminPool } from '../db.js'
import { resolveWorkForRecording } from './catalog.js'
import { SourceBusyError } from '../lib/rateLimit.js'

/** Peças de informação musical que o FretFlow procura, por ordem de utilidade. */
export const TARGETS = ['key', 'chords', 'rhythm', 'structure', 'tablature', 'score', 'audio', 'bpm']

/**
 * Fornecedores de *conteúdo* musical (acordes, tablatura, partitura).
 * Cada um tem licença própria e diz se está disponível. Nenhum é simulado:
 * se não estiver integrado, diz que não está.
 */
export const CONTENT_PROVIDERS = [
  {
    id: 'fretflow',
    label: 'FretFlow (conteúdo original e verificado)',
    provides: ['key', 'chords', 'rhythm', 'structure', 'tablature', 'bpm'],
    available: true,
    license: 'Interno',
  },
  {
    id: 'chordonomicon',
    label: 'Chordonomicon (progressões de acordes)',
    provides: ['key', 'chords', 'structure'],
    available: false,
    reason: 'Dataset ainda não importado (Etapa 2). A fonte está registada e licenciada para uso não comercial.',
    license: 'CC BY-NC 4.0',
  },
  {
    id: 'openscore-lieder',
    label: 'OpenScore Lieder (partituras MusicXML)',
    provides: ['score'],
    available: false,
    reason: 'Importação de MusicXML ainda não feita (Etapa 3).',
    license: 'CC0',
  },
  {
    id: 'user-audio',
    label: 'Análise do teu áudio (motor do FretFlow)',
    provides: ['bpm', 'key', 'chords', 'rhythm', 'structure'],
    available: true,
    reason: null,
    license: 'Fornecido pelo utilizador',
    action: '/analysis',
    note: 'Estimativas a partir de um ficheiro de áudio que envies. Não substitui uma fonte verificada.',
  },
]

const STEP = (name, status, detail = null) => ({ name, status, detail, at: new Date().toISOString() })

/** O que já está guardado para uma gravação (e para a obra dela). */
async function storedData(recording, userId) {
  const found = {}
  const evidence = {}
  if (recording?.first_release_year) { found.year = recording.first_release_year; evidence.year = 'musicbrainz' }
  if (recording?.duration_ms) { found.durationSec = Math.round(recording.duration_ms / 1000); evidence.durationSec = 'musicbrainz' }
  if (recording?.album_id) { found.album = true; evidence.album = 'musicbrainz' }
  if (recording?.isrcs?.length) { found.isrc = recording.isrcs[0]; evidence.isrc = 'musicbrainz' }

  if (recording?.work_id) {
    const { rows: chords } = await adminPool.query(
      `SELECT wc.key_name, wc.bpm, wc.meter, wc.structure, wc.chords, wc.confidence, wc.verified,
              wc.method, s.id AS source_id, s.label AS source_label, s.license, s.attribution
         FROM work_chords wc JOIN sources s ON s.id = wc.source_id
        WHERE wc.work_id = $1
        ORDER BY wc.verified DESC, wc.confidence DESC NULLS LAST
        LIMIT 5`,
      [recording.work_id],
    )
    if (chords.length) {
      const best = chords[0]
      found.chords = {
        count: Array.isArray(best.chords) ? best.chords.length : 0,
        key: best.key_name, bpm: best.bpm, meter: best.meter,
        verified: best.verified, confidence: best.confidence, method: best.method,
      }
      evidence.chords = best.source_id
      if (best.key_name) { found.key = best.key_name; evidence.key = best.source_id }
      if (best.bpm) { found.bpm = best.bpm; evidence.bpm = best.source_id }
      if (best.meter) { found.meter = best.meter }
      if (best.structure) { found.structure = best.structure; evidence.structure = best.source_id }
      if (best.attribution) found.attribution = best.attribution
      if (best.license) found.chordsLicense = best.license
    }
    const { rows: scores } = await adminPool.query(
      `SELECT ws.id, ws.format, ws.license, ws.attribution, s.id AS source_id, s.label AS source_label
         FROM work_scores ws JOIN sources s ON s.id = ws.source_id
        WHERE ws.work_id = $1 LIMIT 5`,
      [recording.work_id],
    )
    if (scores.length) {
      found.score = { format: scores[0].format, license: scores[0].license }
      evidence.score = scores[0].source_id
      if (found.attribution === undefined && scores[0].attribution) found.attribution = scores[0].attribution
    }
    if (recording.cover_url) { found.cover = true; evidence.cover = 'coverartarchive' }
  }
  // uma análise de áudio já feita para esta gravação serve de evidência
  if (recording?.mbid) {
    const { rows: analyses } = await adminPool.query(
      `SELECT j.id, j.finished_at, r.bpm, r.key_name, r.meter, r.chords, r.confidence
         FROM analysis_jobs j JOIN analysis_results r ON r.job_id = j.id
        WHERE j.user_id = $1 AND j.status = 'done' AND j.target_id = $2
        ORDER BY j.finished_at DESC LIMIT 1`,
      [userId, recording.mbid],
    ).catch(() => ({ rows: [] }))
    const analysis = analyses[0]
    if (analysis) {
      const chords = Array.isArray(analysis.chords) ? analysis.chords : []
      found.audioAnalysis = {
        id: analysis.id,
        bpm: analysis.bpm != null ? Number(analysis.bpm) : null,
        key: analysis.key_name,
        meter: analysis.meter,
        chordCount: chords.length,
        confidence: analysis.confidence?.chords ?? null,
        finishedAt: analysis.finished_at,
      }
      evidence.audioAnalysis = 'fretflow-audio'
      // só se preenche acordes com estimativa quando não há nada verificado
      if (found.chords === undefined && chords.length) {
        found.chords = {
          count: chords.length,
          key: analysis.key_name,
          bpm: analysis.bpm != null ? Number(analysis.bpm) : null,
          meter: analysis.meter,
          estimated: true,
          confidence: analysis.confidence?.chords ?? null,
        }
        evidence.chords = 'fretflow-audio'
        found.chordsEstimated = true
        if (found.key === undefined && analysis.key_name) { found.key = analysis.key_name; evidence.key = 'fretflow-audio' }
        if (found.bpm === undefined && analysis.bpm) { found.bpm = Number(analysis.bpm); evidence.bpm = 'fretflow-audio' }
        if (found.meter === undefined && analysis.meter) { found.meter = analysis.meter }
      }
    }
  }
  return { found, evidence }
}

function missingFrom(found) {
  return TARGETS.filter((t) => {
    if (t === 'audio') return true // áudio comercial nunca é servido; só o do utilizador
    return found[t] === undefined || found[t] === null || found[t] === false
  })
}

function statusFor(found, missing) {
  const musical = TARGETS.filter((t) => t !== 'audio')
  const have = musical.filter((t) => !missing.includes(t)).length
  if (have === 0) return 'unavailable'
  if (missing.filter((t) => t !== 'audio').length === 0) return 'available'
  return 'partial'
}

/**
 * Executa a descoberta para uma gravação. Grava o resultado e devolve-o.
 * `force` ignora o registo anterior (mas não a cache das fontes).
 */
export async function discoverRecording(userId, mbRecordingId, { force = false } = {}) {
  const steps = []
  const startedAt = new Date().toISOString()

  const targetKey = mbRecordingId
  const previous = await adminPool.query(
    `SELECT * FROM discovery_runs WHERE user_id = $1 AND target_kind = 'recording' AND target_key = $2`,
    [userId, targetKey],
  )
  const fresh = previous.rows[0]
  const isFresh = fresh && (Date.now() - new Date(fresh.updated_at).getTime()) < 6 * 3600 * 1000

  if (fresh && !force) {
    steps.push(STEP('registo-anterior', 'ok', `Estado guardado em ${fresh.updated_at}`))
  }

  // 1. gravação na base de dados local
  const { rows: recRows } = await adminPool.query(
    `SELECT * FROM music_recordings WHERE mbid = $1`,
    [mbRecordingId],
  )
  const recording = recRows[0] ?? null
  steps.push(STEP('gravacao-local', recording ? 'ok' : 'ausente',
    recording ? `«${recording.title}» já identificada` : 'Gravação ainda não guardada'))

  if (isFresh && !force) {
    return { ...fresh, steps: [...(fresh.steps ?? []), ...steps], cached: true }
  }

  // 2. obra da gravação (1 pedido, só se ainda não estiver ligada)
  let workInfo = { workId: recording?.work_id ?? null, workMbid: null }
  try {
    if (!recording?.work_id) {
      const resolved = await resolveWorkForRecording(mbRecordingId)
      workInfo = { workId: resolved.workId, workMbid: resolved.workMbid }
      steps.push(STEP('obra', resolved.workId ? 'ok' : 'ausente',
        resolved.workId ? `Obra: ${resolved.title}` : resolved.reason ?? 'A fonte não indica obra'))
    } else {
      const { rows } = await adminPool.query('SELECT mbid, title FROM music_works WHERE id = $1', [recording.work_id])
      workInfo = { workId: recording.work_id, workMbid: rows[0]?.mbid ?? null }
      steps.push(STEP('obra', 'ok', `Obra já ligada: ${rows[0]?.title ?? '—'}`))
    }
  } catch (err) {
    steps.push(STEP('obra', 'erro', err?.message ?? 'Falha ao resolver a obra'))
    if (!(err instanceof SourceBusyError)) throw err
  }

  const { rows: freshRec } = await adminPool.query('SELECT * FROM music_recordings WHERE mbid = $1', [mbRecordingId])
  const { found, evidence } = await storedData(freshRec[0] ?? recording, userId)
  steps.push(STEP('dados-guardados', Object.keys(found).length ? 'ok' : 'ausente',
    `${Object.keys(found).length} dados encontrados`))

  // 3. fontes de conteúdo disponíveis
  const providers = CONTENT_PROVIDERS.map((p) => ({
    id: p.id, label: p.label, provides: p.provides, available: p.available,
    reason: p.reason ?? null, license: p.license,
  }))
  const usable = providers.filter((p) => p.available)
  steps.push(STEP('fontes-conteudo', usable.length ? 'ok' : 'ausente',
    usable.length ? usable.map((p) => p.label).join(', ') : 'Nenhuma fonte de conteúdo integrada'))

  // 4. o que falta e para onde vai
  const missing = missingFrom(found)
  const routed = missing.map((target) => {
    const options = providers.filter((p) => p.provides.includes(target))
    const available = options.find((p) => p.available)
    return {
      target,
      available: Boolean(available),
      provider: available?.id ?? null,
      reason: available ? null : options[0]?.reason ?? 'Sem fonte que forneça este dado.',
    }
  })
  steps.push(STEP('encaminhamento', 'ok',
    `${routed.filter((r) => r.available).length} de ${routed.length} peças têm quem as forneça`))

  const status = statusFor(found, missing)
  const finishedAt = new Date().toISOString()

  const { rows } = await adminPool.query(
    `INSERT INTO discovery_runs (user_id, target_kind, target_key, status, found, missing, steps, providers,
        routed, evidence, started_at, finished_at)
     VALUES ($1, 'recording', $2, $3, $4::jsonb, $5, $6::jsonb, $7, $8::jsonb, $9::jsonb, $10, now())
     ON CONFLICT (user_id, target_kind, target_key) DO UPDATE SET
       status = EXCLUDED.status, found = EXCLUDED.found, missing = EXCLUDED.missing,
       steps = EXCLUDED.steps, providers = EXCLUDED.providers,
       routed = EXCLUDED.routed, evidence = EXCLUDED.evidence,
       started_at = EXCLUDED.started_at,
       finished_at = EXCLUDED.finished_at, error = NULL
     RETURNING *`,
    [
      userId, targetKey, status, JSON.stringify(found), missing,
      JSON.stringify([...steps, STEP('concluido', status, `${Object.keys(found).length} dados · faltam ${missing.length}`)]),
      CONTENT_PROVIDERS.map((p) => p.id),
      JSON.stringify(routed), JSON.stringify(evidence), startedAt,
    ],
  )

  return {
    ...rows[0],
    work: workInfo,
    cached: false,
  }
}

/** Lê o último estado conhecido, sem tocar em fontes externas. */
export async function readDiscovery(userId, mbRecordingId) {
  const { rows } = await adminPool.query(
    `SELECT * FROM discovery_runs WHERE user_id = $1 AND target_kind = 'recording' AND target_key = $2`,
    [userId, mbRecordingId],
  )
  return rows[0] ?? null
}

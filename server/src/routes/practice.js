import { Router } from 'express'
import { q, tx } from '../db.js'
import { wrap, str, strArray, int, enumValue, uuid, isoDate, dateOnly, notFound, bad } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'

const router = Router()

const GOAL_CATEGORIES = ['song', 'solo', 'chord', 'scale', 'technique', 'rhythm', 'time', 'theory']
const GOAL_METRICS = ['manual', 'sessions', 'minutes', 'songs']
const GOAL_STATUS = ['active', 'completed', 'paused', 'archived']
const SKILL_KINDS = ['chord', 'scale', 'rhythm', 'technique', 'theory']
const SKILL_STATUS = ['consulted', 'practicing', 'mastered']

// ------------------------------------------------------------------ sessões
router.get('/sessions', wrap(async (req, res) => {
  const limit = int(req.query.limit, 'Limite', { min: 1, max: 200, fallback: 50 })
  const { rows } = await q(req.userId,
    `SELECT ps.*, coalesce(
        (SELECT json_agg(json_build_object('id', s.id, 'title', s.title, 'artist', s.artist) ORDER BY s.title)
           FROM songs s WHERE s.id = ANY(ps.song_ids)), '[]'::json) AS songs
     FROM practice_sessions ps
     WHERE ps.user_id = $1
     ORDER BY ps.started_at DESC LIMIT ${limit}`, [req.userId])
  res.json({ sessions: rows })
}))

router.post('/sessions', wrap(async (req, res) => {
  const b = req.body ?? {}
  const duration = int(b.durationSeconds, 'Duração', { min: 1, max: 24 * 3600 })
  if (!duration) throw bad('A duração da sessão tem de ser indicada.')
  const songIds = Array.isArray(b.songIds) ? b.songIds.filter((s) => typeof s === 'string').map((s) => uuid(s, 'songId')) : []
  const startedAt = isoDate(b.startedAt, 'Início') ?? new Date().toISOString()
  const endedAt = isoDate(b.endedAt, 'Fim')

  const session = await tx(req.userId, async (client) => {
    const r = await client.query(
      `INSERT INTO practice_sessions (user_id, started_at, ended_at, duration_seconds, focus, song_ids,
         exercises, techniques, rating, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.userId, startedAt, endedAt, duration,
        str(b.focus, 'Foco da sessão', { max: 200 }), songIds,
        strArray(b.exercises, 'Exercícios'), strArray(b.techniques, 'Técnicas'),
        int(b.rating, 'Avaliação', { min: 1, max: 5 }), str(b.notes, 'Observações', { max: 4000 })],
    )
    // tempo praticado por música: dividido igualmente pelas músicas ligadas à sessão
    if (songIds.length) {
      const per = Math.round(duration / songIds.length)
      await client.query(
        `UPDATE songs SET practice_seconds = practice_seconds + $3, last_practiced_at = $4
         WHERE user_id = $1 AND id = ANY($2)`, [req.userId, songIds, per, startedAt])
    }
    // progresso automático de objetivos ligados a tempo/sessões
    const minutes = duration / 60
    await client.query(
      `UPDATE goals SET current_value = LEAST(coalesce(target_value, 1e9), current_value + $2),
         status = CASE WHEN target_value IS NOT NULL AND current_value + $2 >= target_value THEN 'completed' ELSE status END,
         completed_at = CASE WHEN target_value IS NOT NULL AND current_value + $2 >= target_value THEN now() ELSE completed_at END
       WHERE user_id = $1 AND status = 'active' AND metric = 'minutes'`, [req.userId, minutes])
    await client.query(
      `UPDATE goals SET current_value = LEAST(coalesce(target_value, 1e9), current_value + 1),
         status = CASE WHEN target_value IS NOT NULL AND current_value + 1 >= target_value THEN 'completed' ELSE status END,
         completed_at = CASE WHEN target_value IS NOT NULL AND current_value + 1 >= target_value THEN now() ELSE completed_at END
       WHERE user_id = $1 AND status = 'active' AND metric = 'sessions'`, [req.userId])
    await client.query(
      `UPDATE skills SET last_practiced_at = $3,
         status = CASE WHEN status = 'consulted' THEN 'practicing' ELSE status END
       WHERE user_id = $1 AND lower(name) = ANY($2)`,
      [req.userId, (b.techniques ?? []).map((t) => String(t).toLowerCase()), startedAt])
    return r.rows[0]
  })

  await logEvent(req.userId, 'session.logged', {
    entityType: 'session', entityId: session.id,
    label: `Sessão de ${Math.round(duration / 60)} min${session.focus ? ` · ${session.focus}` : ''}`,
    payload: { durationSeconds: duration, songs: songIds.length },
  })
  res.status(201).json({ session })
}))

router.put('/sessions/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const b = req.body ?? {}
  const current = await q(req.userId, 'SELECT * FROM practice_sessions WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!current.rowCount) throw notFound('Sessão não encontrada.')
  const prev = current.rows[0]
  const duration = int(b.durationSeconds, 'Duração', { min: 1, max: 24 * 3600, fallback: prev.duration_seconds })
  const { rows } = await q(req.userId,
    `UPDATE practice_sessions SET duration_seconds = $3, focus = $4, exercises = $5, techniques = $6,
       rating = $7, notes = $8, started_at = $9
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, req.userId, duration,
      b.focus === undefined ? prev.focus : str(b.focus, 'Foco', { max: 200 }),
      b.exercises === undefined ? prev.exercises : strArray(b.exercises, 'Exercícios'),
      b.techniques === undefined ? prev.techniques : strArray(b.techniques, 'Técnicas'),
      b.rating === undefined ? prev.rating : int(b.rating, 'Avaliação', { min: 1, max: 5 }),
      b.notes === undefined ? prev.notes : str(b.notes, 'Observações', { max: 4000 }),
      isoDate(b.startedAt, 'Início') ?? prev.started_at])
  await logEvent(req.userId, 'session.updated', { entityType: 'session', entityId: id, label: 'Sessão actualizada' })
  res.json({ session: rows[0] })
}))

router.delete('/sessions/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rowCount } = await q(req.userId, 'DELETE FROM practice_sessions WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rowCount) throw notFound('Sessão não encontrada.')
  await logEvent(req.userId, 'session.deleted', { entityType: 'session', entityId: null, label: 'Sessão removida' })
  res.json({ ok: true })
}))

// ---------------------------------------------------------------- objetivos
router.get('/goals', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    `SELECT g.*, s.title AS song_title FROM goals g
     LEFT JOIN songs s ON s.id = g.song_id
     WHERE g.user_id = $1
     ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
              g.due_date NULLS LAST, g.created_at DESC`, [req.userId])
  res.json({ goals: rows })
}))

function goalPayload(b) {
  return {
    title: str(b.title, 'Título', { required: true, max: 160 }),
    description: str(b.description, 'Descrição', { max: 2000 }),
    category: enumValue(b.category, GOAL_CATEGORIES, 'Categoria', 'technique'),
    metric: enumValue(b.metric, GOAL_METRICS, 'Métrica', 'manual'),
    target_value: b.targetValue === undefined || b.targetValue === null || b.targetValue === ''
      ? null : Number(b.targetValue),
    unit: str(b.unit, 'Unidade', { max: 20 }),
    due_date: dateOnly(b.dueDate, 'Data limite'),
    song_id: b.songId ? uuid(b.songId, 'songId') : null,
  }
}

router.post('/goals', wrap(async (req, res) => {
  const p = goalPayload(req.body ?? {})
  if (p.target_value !== null && (!Number.isFinite(p.target_value) || p.target_value <= 0)) {
    throw bad('O valor alvo tem de ser um número positivo.')
  }
  const { rows } = await q(req.userId,
    `INSERT INTO goals (user_id, title, description, category, metric, target_value, unit, due_date, song_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [req.userId, p.title, p.description, p.category, p.metric, p.target_value, p.unit, p.due_date, p.song_id])
  await logEvent(req.userId, 'goal.created', { entityType: 'goal', entityId: rows[0].id, label: `Objetivo: ${rows[0].title}` })
  res.status(201).json({ goal: rows[0] })
}))

router.patch('/goals/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const b = req.body ?? {}
  const current = await q(req.userId, 'SELECT * FROM goals WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!current.rowCount) throw notFound('Objetivo não encontrado.')
  const prev = current.rows[0]
  const status = b.status ? enumValue(b.status, GOAL_STATUS, 'Estado') : prev.status
  const { rows } = await q(req.userId,
    `UPDATE goals SET title = $3, description = $4, category = $5, metric = $6, target_value = $7,
       current_value = $8, unit = $9, due_date = $10, status = $11, song_id = $12,
       completed_at = CASE WHEN $11 = 'completed' THEN coalesce(completed_at, now()) ELSE NULL END
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, req.userId,
      b.title === undefined ? prev.title : str(b.title, 'Título', { required: true, max: 160 }),
      b.description === undefined ? prev.description : str(b.description, 'Descrição', { max: 2000 }),
      enumValue(b.category, GOAL_CATEGORIES, 'Categoria', prev.category),
      enumValue(b.metric, GOAL_METRICS, 'Métrica', prev.metric),
      b.targetValue === undefined ? prev.target_value : (b.targetValue === null ? null : Number(b.targetValue)),
      b.currentValue === undefined ? prev.current_value : Number(b.currentValue) || 0,
      b.unit === undefined ? prev.unit : str(b.unit, 'Unidade', { max: 20 }),
      b.dueDate === undefined ? prev.due_date : dateOnly(b.dueDate, 'Data limite'),
      status,
      b.songId === undefined ? prev.song_id : (b.songId ? uuid(b.songId, 'songId') : null)])
  await logEvent(req.userId, 'goal.updated', {
    entityType: 'goal', entityId: id,
    label: status === 'completed' && prev.status !== 'completed' ? `Objetivo concluído: ${rows[0].title}` : `Objetivo actualizado: ${rows[0].title}`,
  })
  res.json({ goal: rows[0] })
}))

router.delete('/goals/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rowCount } = await q(req.userId, 'DELETE FROM goals WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rowCount) throw notFound('Objetivo não encontrado.')
  await logEvent(req.userId, 'goal.deleted', { entityType: 'goal', entityId: null, label: 'Objetivo removido' })
  res.json({ ok: true })
}))

// -------------------------------------------------------------- competências
router.get('/skills', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    `SELECT * FROM skills WHERE user_id = $1
     ORDER BY CASE status WHEN 'mastered' THEN 0 WHEN 'practicing' THEN 1 ELSE 2 END, kind, name`, [req.userId])
  res.json({ skills: rows })
}))

router.post('/skills', wrap(async (req, res) => {
  const b = req.body ?? {}
  const { rows } = await q(req.userId,
    `INSERT INTO skills (user_id, name, kind, status, level, notes)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id, kind, lower(btrim(name))) DO UPDATE SET
       status = EXCLUDED.status, level = EXCLUDED.level, notes = EXCLUDED.notes, updated_at = now()
     RETURNING *`,
    [req.userId,
      str(b.name, 'Nome', { required: true, max: 120 }),
      enumValue(b.kind, SKILL_KINDS, 'Tipo', 'technique'),
      enumValue(b.status, SKILL_STATUS, 'Estado', 'consulted'),
      int(b.level, 'Nível', { min: 0, max: 5, fallback: 0 }),
      str(b.notes, 'Notas', { max: 2000 })])
  await logEvent(req.userId, 'skill.saved', { entityType: 'skill', entityId: rows[0].id, label: `Competência: ${rows[0].name}` })
  res.status(201).json({ skill: rows[0] })
}))

router.patch('/skills/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const b = req.body ?? {}
  const current = await q(req.userId, 'SELECT * FROM skills WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!current.rowCount) throw notFound('Competência não encontrada.')
  const prev = current.rows[0]
  const { rows } = await q(req.userId,
    `UPDATE skills SET name = $3, kind = $4, status = $5, level = $6, notes = $7,
       last_practiced_at = CASE WHEN $5 <> 'consulted' THEN now() ELSE last_practiced_at END
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, req.userId,
      b.name === undefined ? prev.name : str(b.name, 'Nome', { required: true, max: 120 }),
      enumValue(b.kind, SKILL_KINDS, 'Tipo', prev.kind),
      enumValue(b.status, SKILL_STATUS, 'Estado', prev.status),
      int(b.level, 'Nível', { min: 0, max: 5, fallback: prev.level }),
      b.notes === undefined ? prev.notes : str(b.notes, 'Notas', { max: 2000 })])
  await logEvent(req.userId, 'skill.updated', {
    entityType: 'skill', entityId: id,
    label: `Competência ${rows[0].name}: ${rows[0].status === 'mastered' ? 'dominada' : rows[0].status === 'practicing' ? 'em treino' : 'consultada'}`,
  })
  res.json({ skill: rows[0] })
}))

router.delete('/skills/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rowCount } = await q(req.userId, 'DELETE FROM skills WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rowCount) throw notFound('Competência não encontrada.')
  res.json({ ok: true })
}))

export default router

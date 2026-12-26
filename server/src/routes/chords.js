import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, bool, enumValue, int, notFound, strArray } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'

const router = Router()

router.get('/', wrap(async (req, res) => {
  const clauses = []
  const params = [req.userId]
  const search = str(req.query.search, 'Pesquisa', { max: 60 })
  if (search) {
    params.push(`%${search.toLowerCase()}%`)
    clauses.push(`(lower(c.name) LIKE $${params.length} OR lower(c.root) LIKE $${params.length}
      OR lower(c.category) LIKE $${params.length})`)
  }
  if (req.query.category) {
    params.push(String(req.query.category))
    clauses.push(`c.category = $${params.length}`)
  }
  if (req.query.root) {
    params.push(String(req.query.root))
    clauses.push(`c.root = $${params.length}`)
  }
  if (req.query.quality) {
    params.push(String(req.query.quality))
    clauses.push(`c.quality = $${params.length}`)
  }
  if (req.query.notes) {
    params.push(strArray(String(req.query.notes).split(','), 'Notas', { maxItems: 8, maxLen: 4 }))
    clauses.push(`c.notes @> $${params.length}::text[]`)
  }
  if (req.query.favorite === 'true') clauses.push('coalesce(cs.is_favorite, false) = true')
  if (req.query.status) {
    params.push(enumValue(String(req.query.status), ['none', 'practicing', 'mastered'], 'Estado'))
    clauses.push(`coalesce(cs.status, 'none') = $${params.length}`)
  }
  const limit = int(req.query.limit, 'Limite', { min: 1, max: 400, fallback: 200 })
  const offset = int(req.query.offset, 'Offset', { min: 0, max: 10000, fallback: 0 })

  const { rows } = await q(req.userId,
    `SELECT c.*, coalesce(cs.is_favorite, false) AS is_favorite, coalesce(cs.status, 'none') AS user_status,
            count(*) OVER () AS total_count
     FROM chords c
     LEFT JOIN chord_user_state cs ON cs.chord_id = c.id AND cs.user_id = $1
     ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
     ORDER BY c.root, c.difficulty, c.quality
     LIMIT ${limit} OFFSET ${offset}`, params)
  res.json({ chords: rows, total: rows[0]?.total_count ? Number(rows[0].total_count) : 0 })
}))

router.get('/facets', wrap(async (req, res) => {
  const [categories, roots, counts] = await Promise.all([
    q(req.userId, 'SELECT category, count(*)::int AS n FROM chords GROUP BY category ORDER BY category'),
    q(req.userId, 'SELECT root, count(*)::int AS n FROM chords GROUP BY root ORDER BY root'),
    q(req.userId, `SELECT
        count(*) FILTER (WHERE coalesce(cs.is_favorite,false))::int AS favorites,
        count(*) FILTER (WHERE coalesce(cs.status,'none') = 'mastered')::int AS mastered,
        count(*) FILTER (WHERE coalesce(cs.status,'none') = 'practicing')::int AS practicing,
        count(c.id)::int AS total
      FROM chords c LEFT JOIN chord_user_state cs ON cs.chord_id = c.id AND cs.user_id = $1`, [req.userId]),
  ])
  res.json({ categories: categories.rows, roots: roots.rows, counts: counts.rows[0] })
}))

router.get('/:id', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    `SELECT c.*, coalesce(cs.is_favorite,false) AS is_favorite, coalesce(cs.status,'none') AS user_status
     FROM chords c LEFT JOIN chord_user_state cs ON cs.chord_id = c.id AND cs.user_id = $1
     WHERE c.id = $2`, [req.userId, String(req.params.id)])
  if (!rows.length) throw notFound('Acorde não encontrado.')
  res.json({ chord: rows[0] })
}))

router.put('/:id/state', wrap(async (req, res) => {
  const id = String(req.params.id)
  const exists = await q(req.userId, 'SELECT 1 FROM chords WHERE id = $1', [id])
  if (!exists.rowCount) throw notFound('Acorde não encontrado.')
  const favorite = req.body?.isFavorite === undefined ? null : bool(req.body.isFavorite)
  const status = req.body?.status === undefined ? null : enumValue(req.body.status, ['none', 'practicing', 'mastered'], 'Estado')
  const { rows } = await q(req.userId,
    `INSERT INTO chord_user_state (user_id, chord_id, is_favorite, status)
     VALUES ($1,$2,coalesce($3,false),coalesce($4,'none'))
     ON CONFLICT (user_id, chord_id) DO UPDATE SET
       is_favorite = coalesce($3, chord_user_state.is_favorite),
       status = coalesce($4, chord_user_state.status),
       updated_at = now()
     RETURNING *`, [req.userId, id, favorite, status])
  await logEvent(req.userId, 'chord.state', {
    entityType: 'chord', entityId: null,
    label: `Acorde ${id}: ${status ?? (favorite ? 'favorito' : 'actualizado')}`,
    payload: { chord: id, favorite, status },
  })
  res.json({ state: rows[0] })
}))

export default router

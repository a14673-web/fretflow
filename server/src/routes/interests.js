import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, bool, enumValue, uuid, notFound } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'
import { ARTIST_INDEX } from '../content/artists.mjs'

const router = Router()

// ───────────────────────────────────────────── artistas seguidos (catálogo + manuais)
router.get('/artists', wrap(async (req, res) => {
  const rows = await q(req.userId,
    `SELECT id, slug, display_name, source, is_favorite, weight, origin, created_at
       FROM artist_links WHERE user_id = $1 ORDER BY is_favorite DESC, created_at ASC`, [req.userId])
  res.json({
    artists: rows.rows.map((r) => {
      const cat = r.slug ? ARTIST_INDEX.get(r.slug) : null
      return {
        id: r.id,
        slug: r.slug,
        name: cat?.name ?? r.display_name,
        source: r.source,
        isFavorite: r.is_favorite,
        weight: r.weight,
        origin: r.origin,
        genres: cat?.genres ?? [],
        country: cat?.country ?? null,
        era: cat?.era ?? null,
        recognized: Boolean(cat),
        href: r.slug ? `/artists/${r.slug}` : null,
      }
    }),
  })
}))

router.post('/artists', wrap(async (req, res) => {
  const slug = str(req.body?.slug, 'Artista', { max: 80 })
  const manualName = str(req.body?.name, 'Nome do artista', { max: 120 })
  const origin = enumValue(req.body?.origin ?? 'profile', ['profile', 'onboarding', 'artist-page', 'search', 'manual'], 'Origem')
  const weight = Math.min(Math.max(Number(req.body?.weight) || 3, 1), 5)

  if (slug) {
    const artist = ARTIST_INDEX.get(slug)
    if (!artist) return res.status(422).json({ error: 'Esse artista não existe no catálogo. Confirma a seleção.' })
    const ins = await q(req.userId,
      `INSERT INTO artist_links (user_id, slug, display_name, source, weight, origin)
       VALUES ($1,$2,$3,'catalog',$4,$5)
       ON CONFLICT (user_id, slug) WHERE slug IS NOT NULL
       DO UPDATE SET is_favorite = true, weight = excluded.weight, updated_at = now()
       RETURNING id, slug, display_name, source, is_favorite, weight, origin`,
      [req.userId, artist.slug, artist.name, weight, origin])
    await logEvent(req.userId, 'artist.follow', { label: `Segue ${artist.name}`, payload: { slug: artist.slug } })
    await q(req.userId,
      `INSERT INTO interest_events (user_id, target_type, target_id, event, weight) VALUES ($1,'artist',$2,'select',3)`,
      [req.userId, artist.slug])
    return res.status(201).json({
      artist: {
        ...ins.rows[0], name: artist.name, recognized: true, source: 'catalog',
        genres: artist.genres, href: `/artists/${artist.slug}`,
      },
    })
  }

  if (!manualName?.trim()) {
    return res.status(422).json({ error: 'Escreve o nome do artista ou escolhe um resultado do catálogo.' })
  }
  const ins = await q(req.userId,
    `INSERT INTO artist_links (user_id, slug, display_name, source, weight, origin)
     VALUES ($1,NULL,$2,'manual',$3,'manual')
     ON CONFLICT (user_id, lower(display_name))
     DO UPDATE SET is_favorite = true, updated_at = now()
     RETURNING id, slug, display_name, source, is_favorite, weight, origin`,
    [req.userId, manualName.trim(), weight])
  await logEvent(req.userId, 'artist.follow', { label: `Segue ${manualName.trim()} (manual)` })
  res.status(201).json({ artist: { ...ins.rows[0], name: manualName.trim(), recognized: false, source: 'manual', genres: [], href: null } })
}))

router.delete('/artists/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id, 'Artista')
  const del = await q(req.userId, 'DELETE FROM artist_links WHERE user_id = $1 AND id = $2 RETURNING display_name', [req.userId, id])
  if (!del.rows.length) throw notFound('Artista não encontrado.')
  await logEvent(req.userId, 'artist.unfollow', { label: `Deixou de seguir ${del.rows[0].display_name}` })
  res.json({ ok: true })
}))

// ───────────────────────────────────────────── notas pessoais em qualquer conteúdo
router.get('/notes', wrap(async (req, res) => {
  const targetType = req.query.targetType ? enumValue(req.query.targetType, ['work', 'riff', 'solo', 'chord', 'exercise', 'session', 'lesson', 'rhythm'], 'Tipo') : null
  const targetId = str(req.query.targetId, 'Conteúdo', { max: 120 })
  const rows = targetType && targetId
    ? await q(req.userId, `SELECT * FROM content_notes WHERE user_id = $1 AND target_type = $2 AND target_id = $3 ORDER BY created_at DESC`,
      [req.userId, targetType, targetId])
    : await q(req.userId, `SELECT * FROM content_notes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [req.userId])
  res.json({ notes: rows.rows })
}))

router.post('/notes', wrap(async (req, res) => {
  const targetType = enumValue(req.body?.targetType, ['work', 'riff', 'solo', 'chord', 'exercise', 'session', 'lesson', 'rhythm'], 'Tipo de conteúdo')
  const targetId = str(req.body?.targetId, 'Conteúdo', { required: true, max: 120 })
  const body = str(req.body?.body, 'Nota', { required: true, max: 4000 })
  const ins = await q(req.userId,
    `INSERT INTO content_notes (user_id, target_type, target_id, body) VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.userId, targetType, targetId, body])
  await logEvent(req.userId, 'note.created', { label: 'Nota pessoal', payload: { targetType, targetId } })
  res.status(201).json({ note: ins.rows[0] })
}))

router.put('/notes/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id, 'Nota')
  const body = str(req.body?.body, 'Nota', { required: true, max: 4000 })
  const upd = await q(req.userId, `UPDATE content_notes SET body = $1 WHERE user_id = $2 AND id = $3 RETURNING *`, [body, req.userId, id])
  if (!upd.rows.length) throw notFound('Nota não encontrada.')
  res.json({ note: upd.rows[0] })
}))

router.delete('/notes/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id, 'Nota')
  const del = await q(req.userId, 'DELETE FROM content_notes WHERE user_id = $1 AND id = $2 RETURNING id', [req.userId, id])
  if (!del.rows.length) throw notFound('Nota não encontrada.')
  res.json({ ok: true })
}))

// Registo de sinal de interesse (pesquisa, seleção, dispensa)
router.post('/interest', wrap(async (req, res) => {
  const targetType = enumValue(req.body?.targetType, ['artist', 'work', 'chord', 'rhythm', 'collection'], 'Tipo')
  const targetId = str(req.body?.targetId, 'Alvo', { required: true, max: 120 })
  const event = enumValue(req.body?.event, ['search', 'view', 'select', 'add-library', 'dismiss'], 'Evento')
  const weight = Math.min(Math.max(Number(req.body?.weight) || ({ search: 1, view: 1, select: 3, 'add-library': 4, dismiss: -2 })[event], -5), 5)
  await q(req.userId,
    `INSERT INTO interest_events (user_id, target_type, target_id, event, weight) VALUES ($1,$2,$3,$4,$5)`,
    [req.userId, targetType, targetId, event, weight])
  res.status(201).json({ ok: true })
}))

export default router

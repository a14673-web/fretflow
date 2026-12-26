// Rotas do motor musical: identificação no catálogo externo e estado das fontes.
// Todas exigem sessão (montadas depois do requireAuth, como as restantes).

import { Router } from 'express'
import { adminPool } from '../db.js'
import { bad, str, wrap, notFound } from '../lib/http.js'
import { identify, searchRecordings, searchWorks, resolveWorkForRecording } from '../services/catalog.js'
import { mbStatus, SourceBusyError } from '../services/musicbrainz.js'
import { musicbrainzQueue } from '../lib/rateLimit.js'

const router = Router()

function sourceError(res, err) {
  if (err instanceof SourceBusyError) {
    return res.status(503).json({
      error: err.message,
      retryAfterMs: err.retryAfterMs ?? 0,
      source: 'musicbrainz',
      degraded: true,
    })
  }
  throw err
}

// GET /api/catalog/search?q=...&artist=...  →  candidatos pontuados
router.get('/search', wrap(async (req, res) => {
  const q = str(req.query.q, 'q', { max: 200 })
  if (!q || q.trim().length < 2) throw bad('Escreve pelo menos dois caracteres.')
  const artistHint = str(req.query.artist, 'artist', { max: 200 }) ?? ''
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 8))

  const { rows: followedRows } = await adminPool.query(
    'SELECT display_name FROM artist_links WHERE user_id = $1 AND is_favorite = true LIMIT 50',
    [req.userId],
  ).catch(() => ({ rows: [] }))

  try {
    const result = await identify({
      q: q.trim(),
      artistHint,
      limit,
      followedArtists: followedRows.map((r) => r.display_name),
    })
    res.json({
      query: q.trim(),
      artistHint: artistHint || null,
      cached: result.cached,
      ambiguous: result.ambiguous,
      versions: result.versions ?? 0,
      margin: result.margin,
      best: result.best,
      candidates: result.candidates,
      attribution: 'Identificação: MusicBrainz (CC0).',
    })
  } catch (err) {
    sourceError(res, err)
  }
}))

// GET /api/catalog/recordings?q=...  →  pesquisa crua de gravações
router.get('/recordings', wrap(async (req, res) => {
  const q = str(req.query.q, 'q', { max: 200 })
  if (!q || q.trim().length < 2) throw bad('Escreve pelo menos dois caracteres.')
  try {
    const out = await searchRecordings(q.trim(), { limit: Math.min(20, Number(req.query.limit) || 8) })
    res.json({ ...out, attribution: 'Identificação: MusicBrainz (CC0).' })
  } catch (err) {
    sourceError(res, err)
  }
}))

// GET /api/catalog/works?q=...  →  pesquisa de obras (composições)
router.get('/works', wrap(async (req, res) => {
  const q = str(req.query.q, 'q', { max: 200 })
  if (!q || q.trim().length < 2) throw bad('Escreve pelo menos dois caracteres.')
  try {
    const out = await searchWorks(q.trim(), { limit: Math.min(20, Number(req.query.limit) || 8) })
    res.json({ ...out, attribution: 'Identificação: MusicBrainz (CC0).' })
  } catch (err) {
    sourceError(res, err)
  }
}))

// GET /api/catalog/entries/:id  →  ficha de uma obra já guardada (MBID ou uuid)
router.get('/entries/:id', wrap(async (req, res) => {
  const id = String(req.params.id)
  // O MBID da MusicBrainz também é um UUID, por isso não se adivinha pelo formato:
  // procura-se pelo identificador local e pelo MBID na mesma consulta.
  const { rows } = await adminPool.query(
    `SELECT w.id, w.mbid, w.title, w.first_release_year, a.name AS artist, a.mbid AS artist_mbid,
            a.country, a.genres
       FROM music_works w LEFT JOIN music_artists a ON a.id = w.artist_id
      WHERE w.id::text = $1 OR w.mbid = $1
      LIMIT 1`,
    [id],
  )
  if (!rows.length) throw notFound('Obra não encontrada no catálogo local.')
  const work = rows[0]
  const { rows: recordings } = await adminPool.query(
    `SELECT id, mbid, title, duration_ms, isrcs, first_release_date
       FROM music_recordings WHERE work_id = $1 ORDER BY first_release_date NULLS LAST LIMIT 25`,
    [work.id],
  )
  const { rows: chords } = await adminPool.query(
    `SELECT wc.*, s.label AS source_label, s.license AS source_license, s.attribution
       FROM work_chords wc JOIN sources s ON s.id = wc.source_id WHERE wc.work_id = $1`,
    [work.id],
  )
  res.json({ work, recordings, chords })
}))

// GET /api/catalog/recordings/:mbid/work  →  obra da gravação (1 pedido, com cache)
router.get('/recordings/:mbid/work', wrap(async (req, res) => {
  const mbid = String(req.params.mbid)
  if (!/^[0-9a-f-]{36}$/i.test(mbid)) throw bad('MBID inválido.')
  try {
    const out = await resolveWorkForRecording(mbid)
    if (!out.workId) return res.status(200).json({ ...out, available: false })
    res.json({ ...out, available: true, attribution: 'Obra: MusicBrainz (CC0).' })
  } catch (err) {
    sourceError(res, err)
  }
}))

// GET /api/catalog/status  →  saúde e quota da fonte
router.get('/status', wrap(async (_req, res) => {
  const { rows } = await adminPool.query(
    `SELECT status, count(*)::int AS n FROM source_requests
      WHERE source_id = 'musicbrainz' AND at > now() - interval '24 hours' GROUP BY status ORDER BY status`,
  )
  res.json({
    musicbrainz: mbStatus(),
    queue: musicbrainzQueue.state(),
    last24h: rows,
    policy: {
      rateLimit: '1 pedido por segundo por IP (MusicBrainz)',
      userAgentRequired: true,
      cacheDays: 30,
    },
  })
}))

export default router

// Descoberta automática de conteúdo musical ao abrir uma música.

import { Router } from 'express'
import { adminPool } from '../db.js'
import { bad, notFound, wrap } from '../lib/http.js'
import { discoverRecording, readDiscovery, CONTENT_PROVIDERS, TARGETS } from '../services/discovery.js'
import { SourceBusyError } from '../lib/rateLimit.js'
import { coverArtUrl } from '../services/catalog.js'

const router = Router()
const MBID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function mbidParam(req) {
  const mbid = String(req.params.mbid)
  if (!MBID_RE.test(mbid)) throw bad('Identificador da gravação inválido.')
  return mbid
}

// Ficha da gravação: metadados locais + estado da descoberta (sem ir às fontes).
router.get('/recordings/:mbid', wrap(async (req, res) => {
  const mbid = mbidParam(req)
  const { rows } = await adminPool.query(
    `SELECT r.*, al.title AS album_title, al.year AS album_year, al.cover_url AS album_cover, al.mbid AS album_mbid,
            a.name AS artist, a.mbid AS artist_mbid,
            w.mbid AS work_mbid, w.title AS work_title
       FROM music_recordings r
       LEFT JOIN music_albums al ON al.id = r.album_id
       LEFT JOIN music_artists a ON a.id = r.artist_id
       LEFT JOIN music_works w ON w.id = r.work_id
      WHERE r.mbid = $1`,
    [mbid],
  )
  if (!rows.length) throw notFound('Gravação ainda não identificada. Pesquisa e confirma o artista primeiro.')
  const recording = rows[0]
  const run = await readDiscovery(req.userId, mbid)

  let versions = []
  if (recording.album_id) {
    const { rows: siblings } = await adminPool.query(
      `SELECT mbid, title, variant, duration_ms, first_release_year FROM music_recordings
        WHERE album_id = $1 AND mbid <> $2 ORDER BY title LIMIT 20`,
      [recording.album_id, mbid],
    )
    versions = siblings
  }

  res.json({
    recording: {
      ...recording,
      coverUrl: recording.cover_url ?? recording.album_cover ?? coverArtUrl(recording.album_mbid ?? null),
    },
    versions,
    discovery: run,
    states: ['identified', 'searching', 'available', 'partial', 'unavailable', 'error'],
    targets: TARGETS,
    providers: CONTENT_PROVIDERS,
  })
}))

// Executa (ou repete) a descoberta.
router.post('/recordings/:mbid', wrap(async (req, res) => {
  const mbid = mbidParam(req)
  const force = req.body?.force === true
  try {
    const run = await discoverRecording(req.userId, mbid, { force })
    res.json({ discovery: run })
  } catch (err) {
    if (err instanceof SourceBusyError) {
      return res.status(503).json({
        error: err.message, retryAfterMs: err.retryAfterMs ?? 0, degraded: true,
        discovery: await readDiscovery(req.userId, mbid).catch(() => null),
      })
    }
    throw err
  }
}))

export default router

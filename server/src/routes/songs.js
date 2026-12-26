import { Router } from 'express'
import { q, tx } from '../db.js'
import {
  wrap, str, strArray, int, bool, enumValue, uuid, dateOnly, bad, notFound, ApiError,
} from '../lib/http.js'
import { logEvent } from '../lib/activity.js'
import { WORK_INDEX } from '../content/artists.mjs'

const router = Router()

const STATUSES = ['known', 'learning', 'want', 'paused']
const SECTION_KINDS = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'riff', 'solo', 'outro', 'custom']
const SECTION_STATUSES = ['todo', 'learning', 'practiced', 'mastered']
const STATUS_LABEL = { known: 'Já sei tocar', learning: 'Estou a aprender', want: 'Quero aprender', paused: 'Pausada' }

const SORTS = {
  updated: 's.updated_at DESC',
  created: 's.created_at DESC',
  title: 's.title ASC',
  artist: 'coalesce(s.artist, \'\') ASC, s.title ASC',
  difficulty: 's.difficulty ASC NULLS LAST',
  practiced: 's.last_practiced_at DESC NULLS LAST',
}

function songPayload(b) {
  const difficulty = int(b.difficulty, 'Dificuldade', { min: 1, max: 5 })
  return {
    title: str(b.title, 'Título', { required: true, max: 200 }),
    artist: str(b.artist, 'Artista', { max: 200 }),
    album: str(b.album, 'Álbum', { max: 200 }),
    cover_url: str(b.coverUrl, 'Capa', { max: 1000 }),
    genre: str(b.genre, 'Género', { max: 80 }),
    tuning: strArray(b.tuning, 'Afinação', { maxItems: 12, maxLen: 8 }),
    capo: int(b.capo, 'Capotraste', { min: 0, max: 12, fallback: 0 }),
    song_key: str(b.songKey, 'Tonalidade', { max: 40 }),
    bpm: int(b.bpm, 'BPM', { min: 20, max: 320 }),
    difficulty,
    difficulty_source: difficulty ? enumValue(b.difficultySource, ['user', 'estimate', 'unknown'], 'Origem da dificuldade', 'user') : 'unknown',
    status: enumValue(b.status, STATUSES, 'Estado', 'want'),
    is_favorite: bool(b.isFavorite, false),
    chords: strArray(b.chords, 'Acordes', { maxItems: 40, maxLen: 20 }),
    progression: str(b.progression, 'Progressão', { max: 400 }),
    rhythm: str(b.rhythm, 'Ritmo', { max: 200 }),
    techniques: strArray(b.techniques, 'Técnicas', { maxItems: 30, maxLen: 60 }),
    notes: str(b.notes, 'Observações', { max: 8000 }),
    source_url: str(b.sourceUrl, 'Link', { max: 1000 }),
    catalogSongId: str(b.catalogSongId, 'Obra do catálogo', { max: 120 }),
    catalogArtistSlug: str(b.catalogArtistSlug, 'Artista do catálogo', { max: 120 }),
    contentKind: enumValue(b.contentKind, ['song', 'riff', 'solo'], 'Tipo de conteúdo', 'song'),
    rhythmPattern: str(b.rhythmPattern, 'Padrão rítmico', { max: 80 }),
    musicWorkId: b.musicWorkId ? uuid(b.musicWorkId, 'Obra identificada') : null,
    musicWorkMbid: str(b.musicWorkMbid, 'MBID da obra', { max: 64 }),
    musicRecordingMbid: str(b.musicRecordingMbid, 'MBID da gravação', { max: 64 }),
  }
}

/** Resolve a obra do catálogo externo (id local ou MBID) e devolve o id local. */
async function resolveWorkId(client, p) {
  if (!p.musicWorkId && !p.musicWorkMbid) return null
  const { rows } = p.musicWorkId
    ? await client.query('SELECT id FROM music_works WHERE id = $1', [p.musicWorkId])
    : await client.query('SELECT id FROM music_works WHERE mbid = $1', [p.musicWorkMbid])
  if (!rows.length) throw bad('Obra identificada não existe no catálogo local.', 422)
  return rows[0].id
}

/** Preenche o corpo do pedido com metadados do catálogo ANTES da validação. */
function withCatalogDefaults(body = {}) {
  const id = body.catalogSongId
  if (!id) return body
  const work = WORK_INDEX.get(id)
  if (!work) throw bad('Essa obra não existe no catálogo.', 422)
  return {
    ...body,
    title: body.title || work.title,
    artist: body.artist || work.artist,
    album: body.album || work.album || undefined,
    genre: body.genre || (work.genres ?? [])[0] || undefined,
    techniques: body.techniques?.length ? body.techniques : (work.techniques ?? []),
    chords: body.chords?.length ? body.chords : (work.chords ?? []),
    bpm: body.bpm ?? work.bpm ?? undefined,
    capo: body.capo ?? work.capo ?? undefined,
    songKey: body.songKey || work.key || undefined,
    contentKind: work.kind ?? 'song',
    catalogArtistSlug: body.catalogArtistSlug || work.artistSlug || undefined,
  }
}

/** Completa os dados em falta com os metadados verificados do catálogo. */
function applyCatalog(p) {
  if (!p.catalogSongId) return p
  const work = WORK_INDEX.get(p.catalogSongId)
  if (!work) throw bad('Essa obra não existe no catálogo.', 422)
  return {
    ...p,
    title: p.title || work.title,
    artist: p.artist || work.artist,
    album: p.album || work.album || null,
    genre: p.genre || (work.genres ?? [])[0] || null,
    techniques: p.techniques.length ? p.techniques : (work.techniques ?? []),
    chords: p.chords.length ? p.chords : (work.chords ?? []),
    bpm: p.bpm ?? (work.bpm ?? null),
    capo: p.capo ?? (work.capo ?? 0),
    song_key: p.song_key || work.key || null,
    contentKind: p.contentKind || work.kind || 'song',
    catalogArtistSlug: p.catalogArtistSlug || work.artistSlug || null,
    catalogSongId: work.id,
  }
}

router.get('/', wrap(async (req, res) => {
  const clauses = ['s.user_id = $1']
  const params = [req.userId]
  const search = str(req.query.search, 'Pesquisa', { max: 200 })
  if (search) {
    params.push(`%${search}%`)
    clauses.push(`(s.title ILIKE $${params.length} OR coalesce(s.artist,'') ILIKE $${params.length}
      OR coalesce(s.album,'') ILIKE $${params.length} OR array_to_string(s.chords, ' ') ILIKE $${params.length})`)
  }
  if (req.query.status) {
    params.push(enumValue(String(req.query.status), STATUSES, 'Estado'))
    clauses.push(`s.status = $${params.length}`)
  }
  if (req.query.artist) {
    params.push(String(req.query.artist))
    clauses.push(`lower(coalesce(s.artist,'')) = lower($${params.length})`)
  }
  if (req.query.favorite === 'true') clauses.push('s.is_favorite = true')
  if (req.query.difficulty) {
    params.push(int(req.query.difficulty, 'Dificuldade', { min: 1, max: 5 }))
    clauses.push(`s.difficulty = $${params.length}`)
  }
  const sortKey = SORTS[String(req.query.sort)] ? String(req.query.sort) : 'updated'
  const limit = int(req.query.limit, 'Limite', { min: 1, max: 500, fallback: 200 })

  const { rows } = await q(req.userId,
    `SELECT s.*, 
       (SELECT count(*)::int FROM song_sections ss WHERE ss.song_id = s.id) AS section_count,
       (SELECT count(*)::int FROM song_sections ss WHERE ss.song_id = s.id AND ss.status = 'mastered') AS sections_mastered,
       (SELECT count(*)::int FROM content_files cf WHERE cf.song_id = s.id) AS file_count
     FROM songs s
     WHERE ${clauses.join(' AND ')}
     ORDER BY ${SORTS[sortKey]}
     LIMIT ${limit}`,
    params,
  )
  res.json({ songs: rows })
}))

router.get('/meta', wrap(async (req, res) => {
  const [counts, artists, genres, chords] = await Promise.all([
    q(req.userId, `SELECT status, count(*)::int AS n FROM songs WHERE user_id = $1 GROUP BY status`, [req.userId]),
    q(req.userId, `SELECT artist, count(*)::int AS n FROM songs
      WHERE user_id = $1 AND coalesce(artist,'') <> '' GROUP BY artist ORDER BY artist`, [req.userId]),
    q(req.userId, `SELECT genre, count(*)::int AS n FROM songs
      WHERE user_id = $1 AND coalesce(genre,'') <> '' GROUP BY genre ORDER BY genre`, [req.userId]),
    q(req.userId, `SELECT unnest(chords) AS chord, count(*)::int AS n FROM songs
      WHERE user_id = $1 GROUP BY 1 ORDER BY n DESC, 1 LIMIT 40`, [req.userId]),
  ])
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]))
  counts.rows.forEach((r) => { byStatus[r.status] = r.n })
  res.json({ byStatus, total: Object.values(byStatus).reduce((a, b) => a + b, 0), artists: artists.rows, genres: genres.rows, topChords: chords.rows })
}))

// Que gravações identificadas já estão na biblioteca? Permite à pesquisa
// mostrar «na biblioteca» antes de o utilizador clicar em adicionar.
router.get('/library-index', wrap(async (req, res) => {
  const mbids = String(req.query.mbids ?? '')
    .split(',').map((m) => m.trim()).filter(Boolean).slice(0, 100)
  if (!mbids.length) return res.json({ mbids: [] })
  const { rows } = await q(req.userId,
    `SELECT DISTINCT music_recording_mbid FROM songs
      WHERE user_id = $1 AND music_recording_mbid = ANY($2::text[])`,
    [req.userId, mbids])
  res.json({ mbids: rows.map((r) => r.music_recording_mbid) })
}))

router.get('/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const song = await q(req.userId, 'SELECT * FROM songs WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!song.rowCount) throw notFound('Música não encontrada.')
  const [sections, history, files] = await Promise.all([
    q(req.userId, 'SELECT * FROM song_sections WHERE song_id = $1 ORDER BY position, created_at', [id]),
    q(req.userId, `SELECT h.*, u.display_name AS by_name FROM song_status_history h
      LEFT JOIN users u ON u.id = h.user_id
      WHERE h.song_id = $1 ORDER BY h.changed_at DESC LIMIT 60`, [id]),
    q(req.userId, `SELECT id, name, kind, mime_type, byte_size, fidelity, created_at
      FROM content_files WHERE song_id = $1 ORDER BY created_at DESC`, [id]),
  ])
  res.json({ song: song.rows[0], sections: sections.rows, history: history.rows, files: files.rows })
}))

router.post('/', wrap(async (req, res) => {
  const p = songPayload(withCatalogDefaults(req.body ?? {}))
  const pc = applyCatalog(p)
  const created = await tx(req.userId, async (client) => {
    const r = await client.query(
      `INSERT INTO songs (user_id, title, artist, album, cover_url, genre, tuning, capo, song_key, bpm,
         difficulty, difficulty_source, status, is_favorite, chords, progression, rhythm, techniques, notes, source_url,
         catalog_song_id, catalog_artist_slug, content_kind, rhythm_pattern,
         started_at, mastered_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,
         CASE WHEN $13 = 'learning' THEN CURRENT_DATE END,
         CASE WHEN $13 = 'known' THEN now() END)
       RETURNING *`,
      [req.userId, p.title, p.artist, p.album, p.cover_url, p.genre, p.tuning, p.capo, p.song_key, p.bpm,
        p.difficulty, p.difficulty_source, p.status, p.is_favorite, p.chords, p.progression, p.rhythm,
        p.techniques, p.notes, p.source_url, p.catalogSongId ?? null, p.catalogArtistSlug ?? null,
        p.contentKind ?? 'song', p.rhythmPattern ?? null],
    )
    let song = r.rows[0]
    const workId = await resolveWorkId(client, p)
    if (workId || p.musicRecordingMbid) {
      const upd = await client.query(
        `UPDATE songs SET music_work_id = COALESCE($3, music_work_id),
           music_recording_mbid = COALESCE($4, music_recording_mbid)
         WHERE id = $1 AND user_id = $2 RETURNING *`,
        [song.id, req.userId, workId, p.musicRecordingMbid ?? null])
      song = upd.rows[0]
    }
    await client.query(
      `INSERT INTO song_status_history (user_id, song_id, from_status, to_status, note)
       VALUES ($1,$2,NULL,$3,'Música adicionada à biblioteca')`, [req.userId, song.id, song.status])
    const details = []
    if (p.chords.length || p.progression) details.push({ name: p.progression ? `Progressão: ${p.progression}` : 'Progressão', kind: 'custom', position: 0 })
    for (const [i, extra] of details.entries()) {
      await client.query(
        `INSERT INTO song_sections (user_id, song_id, name, kind, position) VALUES ($1,$2,$3,$4,$5)`,
        [req.userId, song.id, extra.name, extra.kind, i])
    }
    return song
  })
  await logEvent(req.userId, 'song.created', { entityType: 'song', entityId: created.id, label: `Adicionaste «${created.title}»`, payload: { status: created.status } })
  res.status(201).json({ song: created })
}))

router.put('/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const p = songPayload(withCatalogDefaults(req.body ?? {}))
  const pc = applyCatalog(p)
  const rows = await tx(req.userId, async (client) => {
    const before = await client.query('SELECT * FROM songs WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, req.userId])
    if (!before.rowCount) throw notFound('Música não encontrada.')
    const prev = before.rows[0]
    const r = await client.query(
      `UPDATE songs SET title=$3, artist=$4, album=$5, cover_url=$6, genre=$7, tuning=$8, capo=$9,
         song_key=$10, bpm=$11, difficulty=$12, difficulty_source=$13, status=$14, is_favorite=$15,
         chords=$16, progression=$17, rhythm=$18, techniques=$19, notes=$20, source_url=$21,
         started_at = CASE WHEN $14 = 'learning' AND started_at IS NULL THEN CURRENT_DATE ELSE started_at END,
         mastered_at = CASE WHEN $14 = 'known' AND mastered_at IS NULL THEN now()
                            WHEN $14 <> 'known' THEN NULL ELSE mastered_at END
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [id, req.userId, pc.title, pc.artist, pc.album, p.cover_url, p.genre, p.tuning, p.capo, p.song_key, p.bpm,
        pc.difficulty, pc.difficulty_source, pc.status, p.is_favorite, pc.chords, pc.progression, pc.rhythm,
        pc.techniques, pc.notes, pc.source_url],
    )
    const workId = await resolveWorkId(client, p)
    let out = r.rows
    if (workId || p.musicRecordingMbid) {
      const upd = await client.query(
        `UPDATE songs SET music_work_id = COALESCE($3, music_work_id),
           music_recording_mbid = COALESCE($4, music_recording_mbid)
         WHERE id = $1 AND user_id = $2 RETURNING *`,
        [id, req.userId, workId, p.musicRecordingMbid ?? null])
      out = upd.rows
    }
    if (prev.status !== p.status) {
      await client.query(
        `INSERT INTO song_status_history (user_id, song_id, from_status, to_status, note)
         VALUES ($1,$2,$3,$4,'Estado alterado ao editar')`, [req.userId, id, prev.status, p.status])
    }
    return out
  })
  await logEvent(req.userId, 'song.updated', { entityType: 'song', entityId: id, label: `Editaste «${rows[0].title}»` })
  res.json({ song: rows[0] })
}))

router.patch('/:id/status', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const status = enumValue(req.body?.status, STATUSES, 'Estado')
  const note = str(req.body?.note, 'Nota', { max: 300 })
  const song = await tx(req.userId, async (client) => {
    const before = await client.query('SELECT status, title FROM songs WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, req.userId])
    if (!before.rowCount) throw notFound('Música não encontrada.')
    const prev = before.rows[0]
    const r = await client.query(
      `UPDATE songs SET status = $3,
         started_at = CASE WHEN $3 = 'learning' AND started_at IS NULL THEN CURRENT_DATE ELSE started_at END,
         mastered_at = CASE WHEN $3 = 'known' THEN now() WHEN $3 <> 'known' THEN NULL ELSE mastered_at END
       WHERE id = $1 AND user_id = $2 RETURNING *`, [id, req.userId, status])
    if (prev.status !== status) {
      await client.query(
        `INSERT INTO song_status_history (user_id, song_id, from_status, to_status, note) VALUES ($1,$2,$3,$4,$5)`,
        [req.userId, id, prev.status, status, note])
    }
    return r.rows[0]
  })
  await logEvent(req.userId, 'song.status_changed', {
    entityType: 'song', entityId: id,
    label: `«${song.title}» → ${STATUS_LABEL[status]}`,
    payload: { from: req.body?.previousStatus ?? null, to: status },
  })
  res.json({ song })
}))

router.patch('/:id/favorite', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const favorite = bool(req.body?.isFavorite, true)
  const { rows } = await q(req.userId,
    'UPDATE songs SET is_favorite = $3 WHERE id = $1 AND user_id = $2 RETURNING id, title, is_favorite',
    [id, req.userId, favorite])
  if (!rows.length) throw notFound('Música não encontrada.')
  await logEvent(req.userId, 'song.favorite', { entityType: 'song', entityId: id, label: `${favorite ? 'Favorito' : 'Removido dos favoritos'}: «${rows[0].title}»` })
  res.json({ song: rows[0] })
}))

router.delete('/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId, 'DELETE FROM songs WHERE id = $1 AND user_id = $2 RETURNING title', [id, req.userId])
  if (!rows.length) throw notFound('Música não encontrada.')
  await logEvent(req.userId, 'song.deleted', { entityType: 'song', entityId: null, label: `Removeste «${rows[0].title}»` })
  res.json({ ok: true })
}))

// ------------------------------------------------------------------ secções
router.post('/:id/sections', wrap(async (req, res) => {
  const songId = uuid(req.params.id)
  const b = req.body ?? {}
  const exists = await q(req.userId, 'SELECT 1 FROM songs WHERE id = $1 AND user_id = $2', [songId, req.userId])
  if (!exists.rowCount) throw notFound('Música não encontrada.')
  const { rows } = await q(req.userId,
    `INSERT INTO song_sections (user_id, song_id, name, kind, position, status, tabs, notes, tempo_bpm)
     VALUES ($1,$2,$3,$4, COALESCE($5, (SELECT coalesce(max(position),-1)+1 FROM song_sections WHERE song_id = $2)),
       $6,$7,$8,$9) RETURNING *`,
    [req.userId, songId,
      str(b.name, 'Nome da secção', { required: true, max: 80 }),
      enumValue(b.kind, SECTION_KINDS, 'Tipo de secção', 'custom'),
      int(b.position, 'Posição', { min: 0, max: 100 }),
      enumValue(b.status, SECTION_STATUSES, 'Estado da secção', 'todo'),
      str(b.tabs, 'Tablatura', { max: 20000 }),
      str(b.notes, 'Notas', { max: 4000 }),
      int(b.tempoBpm, 'BPM', { min: 20, max: 320 })],
  )
  await logEvent(req.userId, 'section.created', { entityType: 'song', entityId: songId, label: `Secção «${rows[0].name}»` })
  res.status(201).json({ section: rows[0] })
}))

router.patch('/:id/sections/:sectionId', wrap(async (req, res) => {
  const songId = uuid(req.params.id)
  const sectionId = uuid(req.params.sectionId, 'sectionId')
  const b = req.body ?? {}
  const current = await q(req.userId, 'SELECT * FROM song_sections WHERE id = $1 AND song_id = $2 AND user_id = $3',
    [sectionId, songId, req.userId])
  if (!current.rowCount) throw notFound('Secção não encontrada.')
  const prev = current.rows[0]
  const { rows } = await q(req.userId,
    `UPDATE song_sections SET name = $4, kind = $5, position = $6, status = $7, tabs = $8, notes = $9, tempo_bpm = $10
     WHERE id = $1 AND song_id = $2 AND user_id = $3 RETURNING *`,
    [sectionId, songId, req.userId,
      b.name === undefined ? prev.name : str(b.name, 'Nome', { required: true, max: 80 }),
      enumValue(b.kind, SECTION_KINDS, 'Tipo', prev.kind),
      int(b.position, 'Posição', { min: 0, max: 100, fallback: prev.position }),
      enumValue(b.status, SECTION_STATUSES, 'Estado', prev.status),
      b.tabs === undefined ? prev.tabs : str(b.tabs, 'Tablatura', { max: 20000 }),
      b.notes === undefined ? prev.notes : str(b.notes, 'Notas', { max: 4000 }),
      b.tempoBpm === undefined ? prev.tempo_bpm : int(b.tempoBpm, 'BPM', { min: 20, max: 320 })],
  )
  await logEvent(req.userId, 'section.updated', { entityType: 'song', entityId: songId, label: `Secção «${rows[0].name}» atualizada` })
  res.json({ section: rows[0] })
}))

router.delete('/:id/sections/:sectionId', wrap(async (req, res) => {
  const songId = uuid(req.params.id)
  const sectionId = uuid(req.params.sectionId, 'sectionId')
  const { rowCount } = await q(req.userId,
    'DELETE FROM song_sections WHERE id = $1 AND song_id = $2 AND user_id = $3', [sectionId, songId, req.userId])
  if (!rowCount) throw notFound('Secção não encontrada.')
  await logEvent(req.userId, 'section.deleted', { entityType: 'song', entityId: songId, label: 'Secção removida' })
  res.json({ ok: true })
}))

export default router

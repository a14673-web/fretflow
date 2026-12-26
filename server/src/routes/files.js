import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, enumValue, uuid, int, notFound, bad, ApiError } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'

const router = Router()

const KINDS = ['musicxml', 'midi', 'pdf', 'tab_json', 'image', 'text']
const MAX_BYTES = 8 * 1024 * 1024

router.get('/', wrap(async (req, res) => {
  const params = [req.userId]
  let where = 'user_id = $1'
  if (req.query.songId) { params.push(uuid(String(req.query.songId), 'songId')); where += ` AND song_id = $${params.length}` }
  if (req.query.kind) { params.push(enumValue(String(req.query.kind), KINDS, 'Tipo')); where += ` AND kind = $${params.length}` }
  const { rows } = await q(req.userId,
    `SELECT id, song_id, name, kind, mime_type, byte_size, fidelity, json_content IS NOT NULL AS has_json, created_at
     FROM content_files WHERE ${where} ORDER BY created_at DESC`, params)
  res.json({ files: rows })
}))

router.get('/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId,
    `SELECT id, song_id, name, kind, mime_type, byte_size, fidelity, json_content, created_at
     FROM content_files WHERE id = $1 AND user_id = $2`, [id, req.userId])
  if (!rows.length) throw notFound('Ficheiro não encontrado.')
  res.json({ file: rows[0] })
}))

/** Conteúdo binário (PDF, MIDI, imagem) servido apenas com sessão válida. */
router.get('/:id/raw', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rows } = await q(req.userId,
    `SELECT name, mime_type, data FROM content_files WHERE id = $1 AND user_id = $2`, [id, req.userId])
  if (!rows.length || !rows[0].data) throw notFound('Ficheiro não encontrado.')
  res.setHeader('Content-Type', rows[0].mime_type || 'application/octet-stream')
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(rows[0].name)}"`)
  res.setHeader('Cache-Control', 'private, max-age=60')
  res.send(rows[0].data)
}))

router.post('/', wrap(async (req, res) => {
  const b = req.body ?? {}
  const kind = enumValue(b.kind, KINDS, 'Tipo de ficheiro')
  const name = str(b.name, 'Nome', { required: true, max: 200 })
  let buffer = null
  if (b.dataBase64) {
    if (typeof b.dataBase64 !== 'string') throw bad('Conteúdo inválido.')
    buffer = Buffer.from(b.dataBase64, 'base64')
    if (buffer.length > MAX_BYTES) throw new ApiError(413, 'Ficheiro demasiado grande (máximo 8 MB).')
    if (buffer.length === 0) throw bad('O ficheiro está vazio.')
  }
  if (!buffer && !b.jsonContent) throw bad('É necessário conteúdo (ficheiro ou JSON).')
  if (b.songId) {
    const s = await q(req.userId, 'SELECT 1 FROM songs WHERE id = $1 AND user_id = $2', [uuid(b.songId, 'songId'), req.userId])
    if (!s.rowCount) throw notFound('Música não encontrada.')
  }
  const { rows } = await q(req.userId,
    `INSERT INTO content_files (user_id, song_id, name, kind, mime_type, byte_size, data, json_content, fidelity)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, song_id, name, kind, mime_type, byte_size, fidelity, json_content, created_at`,
    [req.userId, b.songId ?? null, name, kind,
      str(b.mimeType, 'Tipo MIME', { max: 120 }) ?? defaultMime(kind),
      buffer ? buffer.length : Buffer.byteLength(JSON.stringify(b.jsonContent ?? {})),
      buffer, b.jsonContent ? JSON.stringify(b.jsonContent) : null,
      enumValue(b.fidelity, ['imported', 'authored', 'generated'], 'Origem', 'imported')])
  await logEvent(req.userId, 'file.created', {
    entityType: 'file', entityId: rows[0].id,
    label: `Conteúdo adicionado: ${rows[0].name}`,
    payload: { kind, byteSize: rows[0].byte_size },
  })
  res.status(201).json({ file: rows[0] })
}))

router.put('/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const b = req.body ?? {}
  const current = await q(req.userId, 'SELECT * FROM content_files WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!current.rowCount) throw notFound('Ficheiro não encontrado.')
  const prev = current.rows[0]
  const { rows } = await q(req.userId,
    `UPDATE content_files SET name = $3, json_content = $4, song_id = $5
     WHERE id = $1 AND user_id = $2
     RETURNING id, song_id, name, kind, mime_type, byte_size, fidelity, json_content, created_at`,
    [id, req.userId,
      b.name === undefined ? prev.name : str(b.name, 'Nome', { required: true, max: 200 }),
      b.jsonContent === undefined ? prev.json_content : JSON.stringify(b.jsonContent),
      b.songId === undefined ? prev.song_id : (b.songId ? uuid(b.songId, 'songId') : null)])
  await logEvent(req.userId, 'file.updated', { entityType: 'file', entityId: id, label: `Conteúdo actualizado: ${rows[0].name}` })
  res.json({ file: rows[0] })
}))

router.delete('/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rowCount } = await q(req.userId, 'DELETE FROM content_files WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rowCount) throw notFound('Ficheiro não encontrado.')
  await logEvent(req.userId, 'file.deleted', { entityType: 'file', entityId: null, label: 'Conteúdo removido' })
  res.json({ ok: true })
}))

function defaultMime(kind) {
  return {
    musicxml: 'application/vnd.recordare.musicxml+xml',
    midi: 'audio/midi',
    pdf: 'application/pdf',
    image: 'image/png',
    tab_json: 'application/json',
    text: 'text/plain',
  }[kind] ?? 'application/octet-stream'
}

export default router

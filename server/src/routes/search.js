// Pesquisa universal: artistas, álbuns, gravações e versões.
// Funde as fontes configuradas, deduplica versões e devolve parciais quando
// uma fonte falha — com o estado de cada fonte bem visível.

import { Router } from 'express'
import { bad, str, wrap } from '../lib/http.js'
import { adapterStatus, searchEverywhere } from '../services/sources/index.js'
import { mergeByDedupe } from '../services/dedupe.js'

const router = Router()
const TYPES = ['recording', 'artist', 'album']

function sortItems(items, type) {
  if (type === 'recording') {
    return items.sort((a, b) =>
      (b.score ?? 0) - (a.score ?? 0) || (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title))
  }
  return items.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.title.localeCompare(b.title))
}

router.get('/', wrap(async (req, res) => {
  const q = str(req.query.q, 'q', { max: 200 })
  if (!q || q.trim().length < 2) throw bad('Escreve pelo menos dois caracteres.')
  const types = String(req.query.types ?? TYPES.join(','))
    .split(',').map((t) => t.trim()).filter((t) => TYPES.includes(t))
  if (!types.length) throw bad(`types tem de incluir algum de: ${TYPES.join(', ')}.`)
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 8))

  const raw = await searchEverywhere({ q: q.trim(), types, limit })
  const grouped = {
    recordings: sortItems(mergeByDedupe(raw.recordings), 'recording').slice(0, limit),
    artists: sortItems(mergeByDedupe(raw.artists), 'artist').slice(0, Math.min(limit, 6)),
    albums: sortItems(mergeByDedupe(raw.albums), 'album').slice(0, Math.min(limit, 6)),
  }

  const failed = raw.providers.filter((p) => !p.ok && p.configured)
  res.json({
    query: q.trim(),
    types,
    ...grouped,
    counts: {
      recordings: grouped.recordings.length,
      artists: grouped.artists.length,
      albums: grouped.albums.length,
    },
    providers: raw.providers,
    partial: failed.length > 0,
    notice: failed.length
      ? `Resultados parciais: ${failed.map((p) => `${p.id} (${p.error})`).join('; ')}`
      : null,
    attribution: 'Identificação e metadados: MusicBrainz (CC0) · capas: Cover Art Archive.',
  })
}))

router.get('/sources', wrap(async (_req, res) => {
  res.json({ adapted: adapterStatus().map(({ queue, ...rest }) => ({ ...rest, health: queue })) })
}))

export default router

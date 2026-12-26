// Registo de fontes. O sistema não está acoplado a nenhum fornecedor:
// cada adaptador expõe a mesma interface, pode falhar sozinho, e os resultados
// são fundidos com proveniência. Se uma fonte cair, devolvem-se os parciais.

import * as musicbrainz from './musicbrainz.js'
import * as spotify from './spotify.js'

export const adapters = { musicbrainz, spotify }

export function adapterStatus() {
  return Object.entries(adapters).map(([id, a]) => ({
    id,
    label: a.label,
    configured: typeof a.configured === 'function' ? a.configured() : true,
    queue: typeof a.status === 'function' ? a.status() : null,
  }))
}

/**
 * Pesquisa em todas as fontes configuradas, em série e com tolerância a falhas.
 * Devolve sempre os resultados que conseguiu, mais o estado de cada fonte.
 */
export async function searchEverywhere({ q, types = ['recording', 'artist', 'album'], limit = 8 } = {}) {
  const out = { recordings: [], artists: [], albums: [], providers: [] }

  for (const [id, adapter] of Object.entries(adapters)) {
    const started = Date.now()
    const providerInfo = { id, ok: true, configured: adapter.configured?.() ?? true, cached: false, counts: {}, error: null }
    if (!providerInfo.configured) {
      providerInfo.ok = false
      providerInfo.error = 'Fonte não configurada.'
      out.providers.push({ ...providerInfo, ms: 0 })
      continue
    }
    try {
      if (types.includes('recording')) {
        const res = await adapter.searchRecordings(q, { limit })
        out.recordings.push(...(res.items ?? []))
        providerInfo.cached = res.cached ?? providerInfo.cached
        providerInfo.counts.recordings = res.items?.length ?? 0
      }
      if (types.includes('artist')) {
        const res = await adapter.searchArtists(q, { limit: Math.min(limit, 6) })
        out.artists.push(...(res.items ?? []))
        providerInfo.cached = res.cached ?? providerInfo.cached
        providerInfo.counts.artists = res.items?.length ?? 0
      }
      if (types.includes('album')) {
        const res = await adapter.searchAlbums(q, { limit: Math.min(limit, 6) })
        out.albums.push(...(res.items ?? []))
        providerInfo.cached = res.cached ?? providerInfo.cached
        providerInfo.counts.albums = res.items?.length ?? 0
      }
    } catch (err) {
      providerInfo.ok = false
      providerInfo.error = err?.message ?? 'Falha na fonte.'
    }
    out.providers.push({ ...providerInfo, ms: Date.now() - started })
  }

  return out
}

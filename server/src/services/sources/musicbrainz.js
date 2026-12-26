// Adaptador MusicBrainz — artistas, álbuns (grupos de edições) e gravações.
// Não sabe nada de rotas: recebe uma consulta, devolve entidades normalizadas
// e persiste o que vale a pena guardar.

import {
  upsertAlbum, upsertArtist, upsertRecording, upsertWork, linkExternalId,
  coverArtUrl, parseMbDate, readCache, writeCache,
} from '../catalog.js'
import { mbRequest } from '../musicbrainz.js'
import { classifyVariant, dedupeKey } from '../dedupe.js'

export const id = 'musicbrainz'
export const label = 'MusicBrainz'
export const configured = () => true

const CACHE_DAYS = 30

function year(value) {
  return parseMbDate(value).year ?? null
}

function artistOf(entity) {
  const credit = (entity['artist-credit'] ?? []).find((c) => c && c.artist)
  return { name: credit?.artist?.name ?? credit?.name ?? null, mbid: credit?.artist?.id ?? null, raw: credit?.artist ?? null }
}

// ------------------------------------------------------------------ pesquisa

export async function searchArtists(query, { limit = 6 } = {}) {
  const key = `artist|${query}|${limit}`
  const cached = await readCache('artist', key)
  if (cached) return { cached: true, items: cached }

  const body = await mbRequest('artist', { query, limit, inc: 'genres+url-rels' })
  const items = []
  for (const a of body.artists ?? []) {
    const row = await upsertArtist(a)
    if (row) await linkExternalId('artist', row.id, 'musicbrainz', row.mbid)
    items.push({
      type: 'artist',
      provider: 'musicbrainz',
      mbid: a.id,
      localId: row?.id ?? null,
      title: a.name,
      artist: null,
      country: a.country ?? null,
      type2: a.type ?? null,
      disambiguation: a.disambiguation ?? null,
      year: year(a['life-span']?.begin),
      genres: (a.genres ?? []).map((g) => g.name),
      score: Number(a.score ?? 0),
      dedupeKey: `artist|${(a.name ?? '').toLowerCase()}|${a.id}`,
    })
  }
  await writeCache('artist', key, items)
  return { cached: false, items }
}

export async function searchAlbums(query, { limit = 6 } = {}) {
  const key = `album|${query}|${limit}`
  const cached = await readCache('album', key)
  if (cached) return { cached: true, items: cached }

  const body = await mbRequest('release-group', { query, limit, inc: 'artist-credits' })
  const items = []
  for (const rg of body['release-groups'] ?? []) {
    const artist = artistOf(rg)
    const artistRow = await upsertArtist(artist.raw)
    if (artistRow) await linkExternalId('artist', artistRow.id, 'musicbrainz', artistRow.mbid)
    const albumRow = await upsertAlbum({ ...rg, coverUrl: coverArtUrl(rg.id) }, artistRow?.id)
    items.push({
      type: 'album',
      provider: 'musicbrainz',
      mbid: rg.id,
      localId: albumRow?.id ?? null,
      title: rg.title,
      artist: artist.name,
      artistMbid: artist.mbid,
      year: year(rg['first-release-date']),
      primaryType: rg['primary-type'] ?? null,
      secondaryTypes: rg['secondary-types'] ?? [],
      coverUrl: coverArtUrl(rg.id),
      score: Number(rg.score ?? 0),
      dedupeKey: `album|${(rg.title ?? '').toLowerCase()}|${artist.name ?? ''}`.toLowerCase(),
    })
  }
  await writeCache('album', key, items)
  return { cached: false, items }
}

export async function searchRecordings(query, { limit = 10 } = {}) {
  const key = `recording|${query}|${limit}`
  const cached = await readCache('recording-universal', key)
  if (cached) return { cached: true, items: cached }

  const body = await mbRequest('recording', {
    query, limit, inc: 'artist-credits+isrcs+releases+release-groups',
  })
  const items = []
  for (const rec of body.recordings ?? []) {
    const artist = artistOf(rec)
    const artistRow = await upsertArtist(artist.raw)
    const releaseGroup = (rec.releases ?? []).map((r) => r?.['release-group']).find((rg) => rg?.id) ?? null
    const albumRow = releaseGroup
      ? await upsertAlbum({ ...releaseGroup, coverUrl: coverArtUrl(releaseGroup.id) }, artistRow?.id)
      : null
    const variant = classifyVariant(rec.title, {
      disambiguation: rec.disambiguation ?? '',
      secondaryTypes: releaseGroup?.['secondary-types'] ?? [],
    })
    const cover = coverArtUrl(releaseGroup?.id ?? null)
    const row = await upsertRecording(rec, null, {
      artist: artist.name,
      artistId: artistRow?.id ?? null,
      albumId: albumRow?.id ?? null,
      coverUrl: cover,
      variant: variant.variant,
      dedupeKey: dedupeKey({ title: rec.title, artist: artist.name, variant: variant.variant, durationMs: rec.length }),
    })
    if (row) await linkExternalId('recording', row.id, 'musicbrainz', row.mbid)
    items.push({
      type: 'recording',
      provider: 'musicbrainz',
      mbid: rec.id,
      localId: row?.id ?? null,
      title: rec.title,
      artist: artist.name,
      artistMbid: artist.mbid,
      album: (rec.releases ?? []).find((r) => r?.title)?.title ?? null,
      albumMbid: releaseGroup?.id ?? null,
      year: year(rec['first-release-date']) ?? year((rec.releases ?? []).find((r) => r?.date)?.date),
      durationMs: rec.length ?? null,
      isrcs: rec.isrcs ?? [],
      variant: variant.variant,
      variantNote: variant.remaster ? 'remaster' : null,
      disambiguation: rec.disambiguation ?? null,
      coverUrl: cover,
      score: Number(rec.score ?? 0),
      dedupeKey: dedupeKey({ title: rec.title, artist: artist.name, variant: variant.variant, durationMs: rec.length }),
    })
  }
  await writeCache('recording-universal', key, items)
  return { cached: false, items }
}

/** Versões conhecidas de uma obra/gravação: mesma obra, artistas ou edições diferentes. */
export async function versionsOf({ mbWorkId, title, artist }) {
  if (!title) return { items: [] }
  const clauses = [`recording:"${title.replace(/"/g, '')}"`]
  if (artist) clauses.push(`artist:"${artist.replace(/"/g, '')}"`)
  const body = await mbRequest('recording', {
    query: clauses.join(' AND '), limit: 25, inc: 'artist-credits+releases+release-groups',
  })
  const items = (body.recordings ?? []).map((rec) => {
    const a = artistOf(rec)
    const releaseGroup = (rec.releases ?? []).map((r) => r?.['release-group']).find((rg) => rg?.id) ?? null
    const variant = classifyVariant(rec.title, {
      disambiguation: rec.disambiguation ?? '',
      secondaryTypes: releaseGroup?.['secondary-types'] ?? [],
    })
    return {
      type: 'recording',
      provider: 'musicbrainz',
      mbid: rec.id,
      title: rec.title,
      artist: a.name,
      album: (rec.releases ?? []).find((r) => r?.title)?.title ?? null,
      year: year(rec['first-release-date']),
      durationMs: rec.length ?? null,
      variant: variant.variant,
      variantNote: variant.remaster ? 'remaster' : null,
      coverUrl: coverArtUrl(releaseGroup?.id ?? null),
      score: Number(rec.score ?? 0),
      sameWork: mbWorkId ? undefined : null,
    }
  })
  return { items }
}

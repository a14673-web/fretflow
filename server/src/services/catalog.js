// Music Catalog Service + Music Identification Service.
//
// Responsabilidade:
//  · falar com a fonte (MusicBrainz) e traduzir a resposta para o modelo do FretFlow;
//  · guardar artistas, obras e gravações no PostgreSQL (cache permanente por MBID);
//  · guardar o resultado das pesquisas em source_search_cache, para não repetir pedidos;
//  · pontuar candidatos e devolver a margem, para a interface poder dizer "ambíguo".
//
// Nada aqui inventa dados: se a fonte não devolve uma obra, devolve-se lista vazia.

import { adminPool } from '../db.js'
import { mbRequest, SourceBusyError } from './musicbrainz.js'
import { classifyVariant, dedupeKey } from './dedupe.js'

const SEARCH_TTL_DAYS = 30

/**
 * A MusicBrainz devolve datas completas, parciais ("1994", "1994-05") ou nada.
 * Só uma data completa é guardada como date; o ano é guardado sempre que exista.
 * Nada é completado por adivinhação.
 */
export function parseMbDate(value) {
  const raw = String(value ?? '').trim()
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(raw)
  if (!m) return { date: null, year: null }
  const [, y, mo, d] = m
  return {
    date: mo && d ? `${y}-${mo}-${d}` : null,
    year: Number(y),
  }
}

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------------------------------------------------------------- persistência

export async function upsertArtist(artist) {
  if (!artist?.id || !artist?.name) return null
  const { rows } = await adminPool.query(
    `INSERT INTO music_artists (mbid, name, sort_name, country, disambiguation, type)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (mbid) DO UPDATE SET
       name = EXCLUDED.name,
       sort_name = COALESCE(EXCLUDED.sort_name, music_artists.sort_name),
       country = COALESCE(EXCLUDED.country, music_artists.country),
       disambiguation = COALESCE(EXCLUDED.disambiguation, music_artists.disambiguation),
       type = COALESCE(EXCLUDED.type, music_artists.type),
       fetched_at = now()
     RETURNING id, mbid, name`,
    [artist.id, artist.name, artist['sort-name'] ?? null, artist.country ?? null,
     artist.disambiguation ?? null, artist.type ?? null],
  )
  return rows[0]
}

export async function upsertWork(work, artistId, firstReleaseYear) {
  if (!work?.id || !work?.title) return null
  const { rows } = await adminPool.query(
    `INSERT INTO music_works (mbid, title, artist_id, first_release_year)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (mbid) DO UPDATE SET
       title = EXCLUDED.title,
       artist_id = COALESCE(EXCLUDED.artist_id, music_works.artist_id),
       first_release_year = COALESCE(EXCLUDED.first_release_year, music_works.first_release_year),
       fetched_at = now()
     RETURNING id, mbid, title`,
    [work.id, work.title, artistId, firstReleaseYear ?? null],
  )
  return rows[0]
}

export async function upsertRecording(rec, workId, extra = {}) {
  if (!rec?.id || !rec?.title) return null
  const released = parseMbDate(rec['first-release-date'])
  const variant = extra.variant ?? classifyVariant(rec.title).variant
  const key = extra.dedupeKey ?? dedupeKey({
    title: rec.title,
    artist: extra.artist ?? '',
    variant,
    durationMs: rec.length ?? null,
  })
  try {
  const { rows } = await adminPool.query(
    `INSERT INTO music_recordings (mbid, work_id, title, duration_ms, isrcs, first_release_date,
        first_release_year, album_id, cover_url, variant, variant_source, dedupe_key, disambiguation, artist_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     ON CONFLICT (mbid) DO UPDATE SET
       title = EXCLUDED.title,
       duration_ms = COALESCE(EXCLUDED.duration_ms, music_recordings.duration_ms),
       isrcs = CASE WHEN cardinality(EXCLUDED.isrcs) > 0 THEN EXCLUDED.isrcs ELSE music_recordings.isrcs END,
       first_release_date = COALESCE(EXCLUDED.first_release_date, music_recordings.first_release_date),
       first_release_year = COALESCE(EXCLUDED.first_release_year, music_recordings.first_release_year),
       album_id = COALESCE(EXCLUDED.album_id, music_recordings.album_id),
       artist_id = COALESCE(EXCLUDED.artist_id, music_recordings.artist_id),
       cover_url = COALESCE(EXCLUDED.cover_url, music_recordings.cover_url),
       dedupe_key = COALESCE(EXCLUDED.dedupe_key, music_recordings.dedupe_key),
       work_id = COALESCE(EXCLUDED.work_id, music_recordings.work_id),
       fetched_at = now()
     RETURNING id, mbid, title`,
    [rec.id, workId, rec.title, rec.length ?? null, rec.isrcs ?? [], released.date, released.year,
     extra.albumId ?? null, extra.coverUrl ?? null, variant, 'title+source', key,
     rec.disambiguation ?? null, extra.artistId ?? null],
  )
  return rows[0]
  } catch (err) {
    // Já existe uma gravação com a mesma chave (outra edição do mesmo tema):
    // não se duplica — guarda-se o novo MBID como alias da que já existe.
    if (err?.code === '23505') {
      const existing = await adminPool.query('SELECT id, mbid, title FROM music_recordings WHERE dedupe_key = $1', [key])
      if (existing.rows.length) {
        await linkExternalId('recording', existing.rows[0].id, 'musicbrainz', rec.id)
        return existing.rows[0]
      }
    }
    throw err
  }
}

export async function linkExternalId(entityType, entityId, source, externalId) {
  if (!entityId || !externalId) return
  await adminPool.query(
    `INSERT INTO external_ids (entity_type, entity_id, source, external_id)
     VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
    [entityType, entityId, source, String(externalId)],
  )
}

export async function upsertAlbum(album, artistId) {
  if (!album?.id || !album?.title) return null
  const { rows } = await adminPool.query(
    `INSERT INTO music_albums (mbid, title, artist_id, year, primary_type, secondary_types, cover_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (mbid) DO UPDATE SET
       title = EXCLUDED.title,
       artist_id = COALESCE(EXCLUDED.artist_id, music_albums.artist_id),
       year = COALESCE(EXCLUDED.year, music_albums.year),
       primary_type = COALESCE(EXCLUDED.primary_type, music_albums.primary_type),
       cover_url = COALESCE(EXCLUDED.cover_url, music_albums.cover_url),
       fetched_at = now()
     RETURNING *`,
    [album.id, album.title, artistId ?? null, parseMbDate(album['first-release-date']).year,
     album['primary-type'] ?? null, album['secondary-types'] ?? [], album.coverUrl ?? null],
  )
  return rows[0]
}

/** Endereço da capa no Cover Art Archive (a imagem não é copiada para o servidor). */
export function coverArtUrl(releaseGroupMbid, size = 250) {
  if (!releaseGroupMbid) return null
  return `https://coverartarchive.org/release-group/${releaseGroupMbid}/front-${size}`
}

// ---------------------------------------------------------------- cache de pesquisas

export async function readCache(kind, queryKey) {
  const { rows } = await adminPool.query(
    `SELECT payload FROM source_search_cache
      WHERE source = 'musicbrainz' AND kind = $1 AND query_key = $2 AND expires_at > now()`,
    [kind, queryKey],
  )
  if (!rows.length) return null
  await adminPool.query(
    `UPDATE source_search_cache SET hits = hits + 1
      WHERE source = 'musicbrainz' AND kind = $1 AND query_key = $2`,
    [kind, queryKey],
  ).catch(() => {})
  return rows[0].payload
}

export async function writeCache(kind, queryKey, payload) {
  await adminPool.query(
    `INSERT INTO source_search_cache (source, kind, query_key, payload, expires_at)
     VALUES ('musicbrainz', $1, $2, $3::jsonb, now() + ($4 || ' days')::interval)
     ON CONFLICT (source, kind, query_key) DO UPDATE SET
       payload = EXCLUDED.payload, created_at = now(), expires_at = EXCLUDED.expires_at`,
    [kind, queryKey, JSON.stringify(payload), String(SEARCH_TTL_DAYS)],
  )
}

// ---------------------------------------------------------------- pesquisa

/** Ano mais antigo entre as edições devolvidas (indício, não certeza). */
export function yearFromReleases(rec) {
  const years = (rec.releases ?? [])
    .map((r) => parseMbDate(r?.date).year)
    .filter((y) => Number.isInteger(y))
  return years.length ? Math.min(...years) : null
}

function mapRecording(rec, variantInfo = null) {
  const credit = (rec['artist-credit'] ?? []).find((c) => c && typeof c === 'object' && c.artist)
  const workRel = (rec.relations ?? []).find((rel) => rel?.work)
  const releaseGroup = (rec.releases ?? []).map((r) => r?.['release-group']).find((rg) => rg?.id) ?? null
  const firstRelease = (rec.releases ?? []).find((r) => r?.title) ?? null
  const variant = variantInfo ?? classifyVariant(rec.title, {
    disambiguation: rec.disambiguation ?? '',
    secondaryTypes: releaseGroup?.['secondary-types'] ?? [],
  })
  const base = {
    kind: 'recording',
    mbRecordingId: rec.id,
    mbWorkId: workRel?.work?.id ?? null,
    title: rec.title,
    artist: credit?.artist?.name ?? credit?.name ?? null,
    artistMbid: credit?.artist?.id ?? null,
    year: parseMbDate(rec['first-release-date']).year
      ?? parseMbDate(workRel?.work?.['first-release-date']).year
      ?? yearFromReleases(rec),
    durationMs: rec.length ?? null,
    isrcs: rec.isrcs ?? [],
    releaseCount: Array.isArray(rec.releases) ? rec.releases.length : 0,
    album: firstRelease?.title ?? null,
    mbAlbumId: releaseGroup?.id ?? null,
    coverUrl: coverArtUrl(releaseGroup?.id ?? null),
    variant: variant.variant,
    variantNote: variant.remaster ? 'remaster' : null,
    disambiguation: rec.disambiguation ?? null,
    provider: 'musicbrainz',
    score: Number(rec.score ?? 0),
    source: 'musicbrainz',
  }
  return { ...base, dedupeKey: dedupeKey({ title: base.title, artist: base.artist, variant: base.variant, durationMs: base.durationMs }) }
}

function mapWork(work) {
  const rel = (work.relations ?? []).find((r) => r?.artist)
  return {
    kind: 'work',
    mbRecordingId: null,
    mbWorkId: work.id,
    title: work.title,
    artist: rel?.artist?.name ?? null,
    artistMbid: rel?.artist?.id ?? null,
    year: parseMbDate(work['first-release-date']).year,
    durationMs: null,
    isrcs: [],
    releaseCount: 0,
    score: Number(work.score ?? 0),
    source: 'musicbrainz',
  }
}

/**
 * Pesquisa gravações (com obra associada, quando existe).
 * Devolve { cached, candidates } — candidatos já persistidos na base de dados.
 */
export async function searchRecordings(query, { limit = 8 } = {}) {
  const queryKey = `${normalizeText(query)}|${limit}`
  const cached = await readCache('recording', queryKey)
  if (cached) {
    return { cached: true, candidates: await hydrate(cached) }
  }

  const body = await mbRequest('recording', {
    query,
    limit,
    inc: 'artist-credits+isrcs+releases+work-rels',
  })
  const raw = Array.isArray(body.recordings) ? body.recordings : []
  const candidates = []
  for (const rec of raw) {
    const mapped = mapRecording(rec)
    if (!mapped.title) continue
    const credit = (rec['artist-credit'] ?? []).find((c) => c && c.artist)
    const artistRow = await upsertArtist(credit?.artist)
    const workRel = (rec.relations ?? []).find((rel) => rel?.work)
    const workRow = workRel ? await upsertWork(workRel.work, artistRow?.id, mapped.year) : null
    const recRow = await upsertRecording(rec, workRow?.id)
    if (artistRow) await linkExternalId('artist', artistRow.id, 'musicbrainz', artistRow.mbid)
    if (workRow) await linkExternalId('work', workRow.id, 'musicbrainz', workRow.mbid)
    if (recRow) await linkExternalId('recording', recRow.id, 'musicbrainz', recRow.mbid)
    candidates.push({
      ...mapped,
      workId: workRow?.id ?? null,
      recordingId: recRow?.id ?? null,
      artistId: artistRow?.id ?? null,
    })
  }
  await writeCache('recording', queryKey, candidates)
  return { cached: false, candidates: await hydrate(candidates) }
}

/** Pesquisa obras (composições), útil quando a gravação não devolve relação de obra. */
export async function searchWorks(query, { limit = 8 } = {}) {
  const queryKey = `${normalizeText(query)}|${limit}`
  const cached = await readCache('work', queryKey)
  if (cached) return { cached: true, candidates: await hydrate(cached) }

  const body = await mbRequest('work', { query, limit, inc: 'artist-rels+iswc' })
  const raw = Array.isArray(body.works) ? body.works : []
  const candidates = []
  for (const work of raw) {
    const mapped = mapWork(work)
    if (!mapped.title) continue
    const relArtist = (work.relations ?? []).find((r) => r?.artist)?.artist
    const artistRow = await upsertArtist(relArtist)
    const workRow = await upsertWork(work, artistRow?.id, mapped.year)
    if (workRow) await linkExternalId('work', workRow.id, 'musicbrainz', workRow.mbid)
    candidates.push({
      ...mapped,
      workId: workRow?.id ?? null,
      recordingId: null,
      artistId: artistRow?.id ?? null,
    })
  }
  await writeCache('work', queryKey, candidates)
  return { cached: false, candidates: await hydrate(candidates) }
}

/** Reconfirma na base de dados os candidatos em cache (a cache guarda ids locais). */
async function hydrate(candidates) {
  if (!Array.isArray(candidates) || !candidates.length) return []
  const workIds = candidates.map((c) => c.workId).filter(Boolean)
  const recordingIds = candidates.map((c) => c.recordingId).filter(Boolean)
  const [{ rows: works }, { rows: recs }] = await Promise.all([
    workIds.length
      ? adminPool.query('SELECT id, title, first_release_year FROM music_works WHERE id = ANY($1::uuid[])', [workIds])
      : Promise.resolve({ rows: [] }),
    recordingIds.length
      ? adminPool.query('SELECT id, duration_ms, isrcs FROM music_recordings WHERE id = ANY($1::uuid[])', [recordingIds])
      : Promise.resolve({ rows: [] }),
  ])
  const workMap = new Map(works.map((w) => [w.id, w]))
  const recMap = new Map(recs.map((r) => [r.id, r]))
  return candidates.map((c) => ({
    ...c,
    workId: c.workId && workMap.has(c.workId) ? c.workId : c.workId ?? null,
    recordingId: c.recordingId && recMap.has(c.recordingId) ? c.recordingId : c.recordingId ?? null,
    durationMs: recMap.get(c.recordingId)?.duration_ms ?? c.durationMs ?? null,
    isrcs: recMap.get(c.recordingId)?.isrcs ?? c.isrcs ?? [],
  }))
}

// ---------------------------------------------------------------- obra de uma gravação
/**
 * A pesquisa da MusicBrainz não devolve relações com a obra; só a consulta directa
 * de uma gravação o faz. Por isso a obra é resolvida a pedido (1 pedido por gravação)
 * e guardada. Se já estiver ligada, não há pedido nenhum.
 */
export async function resolveWorkForRecording(mbid) {
  const existing = await adminPool.query(
    `SELECT r.id, r.work_id, w.mbid AS work_mbid, w.title AS work_title
       FROM music_recordings r LEFT JOIN music_works w ON w.id = r.work_id
      WHERE r.mbid = $1`,
    [mbid],
  )
  if (existing.rows.length && existing.rows[0].work_id) {
    return {
      cached: true,
      workId: existing.rows[0].work_id,
      workMbid: existing.rows[0].work_mbid,
      title: existing.rows[0].work_title,
    }
  }

  const body = await mbRequest(`recording/${mbid}`, { inc: 'artist-credits+work-rels+isrcs' })
  const rel = (body.relations ?? []).find((r) => r?.work)
  if (!rel?.work?.id) {
    return { cached: false, workId: null, workMbid: null, title: null, reason: 'A fonte não indica obra para esta gravação.' }
  }
  const artist = (body['artist-credit'] ?? []).find((c) => c && c.artist)?.artist
  const artistRow = await upsertArtist(artist)
  const workRow = await upsertWork(rel.work, artistRow?.id, null)
  const recRow = await upsertRecording(body, workRow?.id)
  if (workRow) await linkExternalId('work', workRow.id, 'musicbrainz', workRow.mbid)
  if (recRow) await linkExternalId('recording', recRow.id, 'musicbrainz', recRow.mbid)
  return { cached: false, workId: workRow?.id ?? null, workMbid: workRow?.mbid ?? null, title: workRow?.title ?? null }
}

// ---------------------------------------------------------------- identificação

/** Semelhança simples e previsível entre duas cadeias (Jaccard de palavras + prefixo). */
export function similarity(a, b) {
  const A = new Set(normalizeText(a).split(' ').filter(Boolean))
  const B = new Set(normalizeText(b).split(' ').filter(Boolean))
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const w of A) if (B.has(w)) inter += 1
  const jaccard = inter / (A.size + B.size - inter)
  const na = normalizeText(a)
  const nb = normalizeText(b)
  const prefix = na.startsWith(nb) || nb.startsWith(na) ? 0.15 : 0
  return Math.min(1, jaccard + prefix)
}

/** Interpreta "artista - título" ou "título" com dica de artista. */
export function parseQuery(q, artistHint = '') {
  const raw = String(q ?? '').trim()
  const dash = raw.split(/\s+[-–—]\s+/)
  if (!artistHint && dash.length === 2) {
    return { title: dash[1].trim(), artist: dash[0].trim(), raw }
  }
  return { title: raw, artist: artistHint ? String(artistHint).trim() : '', raw }
}

/**
 * Identifica a obra/gravação mais provável.
 * Devolve { candidates, best, ambiguous, margin, cached }.
 */
export async function identify({ q, artistHint = '', limit = 8, followedArtists = [] } = {}) {
  const { title, artist } = parseQuery(q, artistHint)
  if (!title) return { candidates: [], best: null, ambiguous: false, margin: 0, cached: false }

  const mbQuery = artist
    ? `recording:"${title}" AND artist:"${artist}"`
    : `recording:"${title}"`
  const { cached, candidates } = await searchRecordings(mbQuery, { limit })

  const followed = new Set(followedArtists.map(normalizeText).filter(Boolean))
  const scored = candidates
    .map((c) => {
      const titleScore = similarity(title, c.title)
      const artistScore = artist ? similarity(artist, c.artist ?? '') : 0
      const sourceScore = Math.min(1, (c.score ?? 0) / 100)
      // Um artista que o utilizador já segue é o sinal mais forte que temos depois
      // do título: quem procura "smells like teen spirit" quer o Nirvana, não uma capa.
      const known = followed.has(normalizeText(c.artist ?? '')) ? 1 : 0
      // Número de edições em que a gravação aparece: indício grosseiro de que é a
      // versão conhecida. Nunca decide sozinho — pesa pouco.
      const popularity = Math.min(1, Math.log10((c.releaseCount ?? 0) + 1) / 1.5)
      const total = Number((
        0.45 * titleScore +
        (artist ? 0.25 : 0) * artistScore +
        0.15 * sourceScore +
        0.10 * known +
        0.05 * popularity
      ).toFixed(4))
      return { ...c, match: { titleScore: Number(titleScore.toFixed(3)), artistScore: Number(artistScore.toFixed(3)), known, total } }
    })
    .sort((a, b) => b.match.total - a.match.total)

  const best = scored[0] ?? null
  // Duas gravações da mesma obra do mesmo artista são versões, não ambiguidade:
  // viver ao vivo ou em estúdio não muda o que o utilizador quer aprender.
  const sameAs = (a, b) => {
    if (!a || !b) return false
    if (normalizeText(a.artist ?? '') !== normalizeText(b.artist ?? '')) return false
    if (a.workId && b.workId) return a.workId === b.workId
    // Sem obra resolvida, o título manda: "X" e "X (live)" são a mesma obra.
    return similarity(a.title, b.title) >= 0.6
  }
  // Agrupar as versões da mesma obra/artista: o utilizador não precisa de ver
  // seis linhas "Smells Like Teen Spirit · Nirvana"; precisa de uma e do número de versões.
  const groups = []
  for (const c of scored) {
    const group = groups.find((g) => sameAs(g[0], c))
    if (group) group.push(c)
    else groups.push([c])
  }
  const collapsed = groups.map((g) => ({ ...g[0], versionCount: g.length }))
  const versions = best ? (groups.find((g) => sameAs(g[0], best))?.length ?? 1) : 0
  const rival = best ? scored.find((c) => !sameAs(c, best)) ?? null : null
  const margin = best ? Number((best.match.total - (rival?.match.total ?? 0)).toFixed(4)) : 0
  // Se o melhor candidato é de um artista que o utilizador segue e o rival não,
  // a escolha é suficientemente clara para não pedir confirmação.
  const decisive = Boolean(best?.match?.known) && !rival?.match?.known
  const ambiguous = Boolean(best && rival) && margin < 0.15 && !decisive
  return { candidates: collapsed, best: collapsed[0] ?? null, ambiguous, margin, versions, cached }
}

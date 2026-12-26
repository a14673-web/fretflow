// Adaptador Spotify — OPCIONAL e desligado por omissão.
//
// Só usa o que as condições da Spotify permitem hoje: pesquisa e metadados
// (GET /v1/search). Não usa audio-features, audio-analysis, recomendações nem
// artistas relacionados — esses endpoints foram retirados às aplicações novas
// em novembro de 2024 e não têm substituto oficial.
//
// Sem SPOTIFY_CLIENT_ID/SPOTIFY_CLIENT_SECRET o adaptador diz que não está
// configurado e não faz pedido nenhum. Nada no produto depende dele.

import { createSourceQueue } from '../../lib/rateLimit.js'
import { classifyVariant, dedupeKey } from '../dedupe.js'

export const id = 'spotify'
export const label = 'Spotify'

const queue = createSourceQueue({ name: 'Spotify', minIntervalMs: 250, cooldownMs: 60_000 })

export const configured = () => Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET)

let token = null
let tokenExpiresAt = 0

async function accessToken() {
  if (token && Date.now() < tokenExpiresAt - 30_000) return token
  const basic = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
  ).toString('base64')
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`Spotify recusou credenciais (${res.status}).`)
  const body = await res.json()
  token = body.access_token
  tokenExpiresAt = Date.now() + (body.expires_in ?? 3600) * 1000
  return token
}

async function api(path, params) {
  return queue.run(async () => {
    const url = new URL(`https://api.spotify.com/v1${path}`)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${await accessToken()}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 429) {
      queue.trip('Spotify pediu para abrandar (429).', 429)
      throw new Error('Spotify pediu para abrandar. Tenta dentro de um minuto.')
    }
    if (!res.ok) throw new Error(`Spotify respondeu ${res.status}.`)
    return res.json()
  })
}

const yearOf = (date) => (date ? Number(String(date).slice(0, 4)) || null : null)
const image = (images) => images?.[0]?.url ?? null

export async function searchRecordings(query, { limit = 10 } = {}) {
  if (!configured()) return { configured: false, items: [] }
  const body = await api('/search', { q: query, type: 'track', limit: Math.min(limit, 10) })
  const items = (body.tracks?.items ?? []).filter(Boolean).map((t) => {
    const variant = classifyVariant(t.name)
    const key = dedupeKey({
      title: t.name, artist: t.artists?.[0]?.name, variant: variant.variant, durationMs: t.duration_ms,
    })
    return {
      type: 'recording',
      provider: 'spotify',
      mbid: null,
      providerId: t.id,
      title: t.name,
      artist: t.artists?.map((a) => a.name).join(', ') ?? null,
      album: t.album?.name ?? null,
      year: yearOf(t.album?.release_date),
      durationMs: t.duration_ms ?? null,
      isrcs: t.external_ids?.isrc ? [t.external_ids.isrc] : [],
      variant: variant.variant,
      variantNote: variant.remaster ? 'remaster' : null,
      coverUrl: image(t.album?.images),
      score: 0,
      dedupeKey: key,
    }
  })
  return { configured: true, items }
}

export async function searchArtists(query, { limit = 6 } = {}) {
  if (!configured()) return { configured: false, items: [] }
  const body = await api('/search', { q: query, type: 'artist', limit: Math.min(limit, 10) })
  return {
    configured: true,
    items: (body.artists?.items ?? []).map((a) => ({
      type: 'artist',
      provider: 'spotify',
      mbid: null,
      providerId: a.id,
      title: a.name,
      genres: a.genres ?? [],
      coverUrl: image(a.images),
      score: 0,
      dedupeKey: `artist|${(a.name ?? '').toLowerCase()}|spotify:${a.id}`,
    })),
  }
}

export async function searchAlbums(query, { limit = 6 } = {}) {
  if (!configured()) return { configured: false, items: [] }
  const body = await api('/search', { q: query, type: 'album', limit: Math.min(limit, 10) })
  return {
    configured: true,
    items: (body.albums?.items ?? []).map((al) => ({
      type: 'album',
      provider: 'spotify',
      mbid: null,
      providerId: al.id,
      title: al.name,
      artist: al.artists?.map((a) => a.name).join(', ') ?? null,
      year: yearOf(al.release_date),
      primaryType: al.album_type ?? null,
      coverUrl: image(al.images),
      score: 0,
      dedupeKey: `album|${(al.name ?? '').toLowerCase()}|${(al.artists?.[0]?.name ?? '').toLowerCase()}`,
    })),
  }
}

export const status = () => ({ id, configured: configured(), ...queue.state() })

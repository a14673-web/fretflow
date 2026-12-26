import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, enumValue } from '../lib/http.js'
import { computeDifficulty } from '../lib/difficulty.js'
import {
  ARTISTS, ARTIST_INDEX, ALL_WORKS, WORK_INDEX, COLLECTIONS, RHYTHMS,
  ORIGINAL_EXERCISES, FAMOUS_RIFFS, PUBLIC_DOMAIN_PIECES,
  searchArtists, searchWorks, similarArtists, artistWorks, worksByKind,
  collectionWorks, normalizeSearch,
} from '../content/artists.mjs'

const router = Router()

/** Níveis usados no catálogo (1–5) para filtrar por perfil. */
const LEVEL_RANGE = { beginner: [1, 2], elementary: [1, 2], intermediate: [2, 3], advanced: [3, 5] }

function workSummary(work, extra = {}) {
  return {
    id: work.id,
    title: work.title,
    artist: work.artist,
    artistSlug: work.artistSlug ?? null,
    kind: work.kind ?? 'song',
    year: work.year ?? null,
    album: work.album ?? null,
    genres: work.genres ?? [],
    techniques: work.techniques ?? [],
    publicDomain: Boolean(work.publicDomain),
    verified: Boolean(work.verified),
    chords: work.chords ?? null,
    capo: work.capo ?? null,
    level: work.level ?? null,
    bpm: work.bpm ?? null,
    hasTab: Boolean(work.tab) || Boolean(work.hasTab),
    ...extra,
  }
}

// ─────────────────────────────────────────────────────────── pesquisa de artistas
// Passo 1 do questionário/perfil: pesquisa real no catálogo, com resultados selecionáveis.
router.get('/artists', wrap(async (req, res) => {
  const search = str(req.query.q, 'Pesquisa', { max: 80 }) ?? ''
  const limit = Math.min(Number(req.query.limit) || 12, 30)
  if (!search.trim()) {
    // Sem pesquisa: artistas alinhados com os géneros favoritos do perfil.
    const prof = await q(req.userId, 'SELECT favorite_genres FROM profiles WHERE user_id = $1', [req.userId])
    const genres = prof.rows[0]?.favorite_genres ?? []
    const picks = ARTISTS
      .map((a) => ({ a, hits: a.genres.filter((g) => genres.includes(g)).length }))
      .sort((x, y) => y.hits - x.hits || x.a.name.localeCompare(y.a.name))
      .slice(0, limit)
      .map(({ a }) => ({ slug: a.slug, name: a.name, genres: a.genres, era: a.era, country: a.country, about: a.about, songCount: a.songs.length }))
    return res.json({ query: null, reason: genres.length ? 'sugeridos pelos teus géneros' : 'catálogo', artists: picks })
  }
  const results = searchArtists(search, limit)
  if (results.length && req.query.track === '1') {
    // Sinal fraco de interesse (pesquisa ≠ favorito).
    await q(req.userId,
      `INSERT INTO interest_events (user_id, target_type, target_id, event, weight) VALUES ($1,'artist',$2,'search',1)`,
      [req.userId, results[0].slug])
  }
  res.json({ query: search, reason: 'resultados do catálogo', artists: results })
}))

// ─────────────────────────────────────────────────────────── página de artista
router.get('/artists/:slug', wrap(async (req, res) => {
  const author = ARTIST_INDEX.get(req.params.slug)
  if (!author) return res.status(404).json({ error: 'Artista não encontrado no catálogo.' })

  const [linksQ, libQ] = await Promise.all([
    q(req.userId, 'SELECT slug, is_favorite, weight FROM artist_links WHERE user_id = $1', [req.userId]),
    q(req.userId, `SELECT id, title, status, difficulty, catalog_song_id, practice_seconds, is_favorite
                   FROM songs WHERE user_id = $1`, [req.userId]),
  ])
  const link = linksQ.rows.find((l) => l.slug === author.slug)
  const libByCatalog = new Map(libQ.rows.filter((s) => s.catalog_song_id).map((s) => [s.catalog_song_id, s]))

  const works = artistWorks(author).map((w) => {
    const inLib = libByCatalog.get(w.id)
    const auto = computeDifficulty({
      chords: w.chords ?? [], techniques: w.techniques ?? [], bpm: w.bpm ?? null,
      kind: w.kind, capo: w.capo ?? null, hasTab: Boolean(w.tab),
    })
    return workSummary(w, {
      difficulty: auto.level ? { level: auto.level, label: auto.label, confidence: auto.confidence } : null,
      inLibrary: inLib ? { songId: inLib.id, status: inLib.status } : null,
    })
  })

  const related = similarArtists(author.slug).map((a) => ({
    slug: a.slug, name: a.name, genres: a.genres, era: a.era, songCount: a.songs.length,
    followed: linksQ.rows.some((l) => l.slug === a.slug),
  }))

  await q(req.userId,
    `INSERT INTO interest_events (user_id, target_type, target_id, event, weight) VALUES ($1,'artist',$2,'view',1)`,
    [req.userId, author.slug])

  res.json({
    artist: {
      slug: author.slug, name: author.name, country: author.country, era: author.era,
      genres: author.genres, styles: author.styles, about: author.about,
      publicDomain: Boolean(author.publicDomain),
      followed: Boolean(link?.is_favorite),
      songCount: author.songs.length,
    },
    works,
    related,
    riffs: works.filter((w) => w.kind === 'riff'),
    solos: works.filter((w) => w.kind === 'solo'),
    techniques: [...new Set(author.songs.flatMap((s) => s.techniques ?? []))].sort(),
    generos: author.genres,
  })
}))

// ─────────────────────────────────────────────────────────── obras (canções/riffs/solos)
router.get('/works', wrap(async (req, res) => {
  const kind = req.query.kind ? enumValue(req.query.kind, ['song', 'riff', 'solo'], 'Tipo') : null
  const search = str(req.query.q, 'Pesquisa', { max: 80 }) ?? ''
  const artistSlug = str(req.query.artist, 'Artista', { max: 80 })
  const genre = str(req.query.genre, 'Género', { max: 40 })
  const limit = Math.min(Number(req.query.limit) || 40, 200)

  let works = ALL_WORKS
  if (kind) works = works.filter((w) => w.kind === kind)
  if (artistSlug) works = works.filter((w) => w.artistSlug === artistSlug)
  if (genre) works = works.filter((w) => (w.genres ?? []).includes(genre))
  if (search.trim()) {
    const ids = new Set(searchWorks(search, { limit: 200, kind }).map((w) => w.id))
    works = works.filter((w) => ids.has(w.id))
  }

  const libQ = await q(req.userId, 'SELECT catalog_song_id FROM songs WHERE user_id = $1 AND catalog_song_id IS NOT NULL', [req.userId])
  const inLib = new Set(libQ.rows.map((r) => r.catalog_song_id))

  res.json({
    total: works.length,
    works: works.slice(0, limit).map((w) => workSummary(w, { inLibrary: inLib.has(w.id) })),
  })
}))

// ─────────────────────────────────────────────────────────── detalhe de obra
router.get('/works/:id', wrap(async (req, res) => {
  const id = req.params.id
  const work = WORK_INDEX.get(id)
  const famous = FAMOUS_RIFFS.find((r) => r.id === id)
  const author = work?.artistSlug ? ARTIST_INDEX.get(work.artistSlug) : null
  if (!work && !famous) return res.status(404).json({ error: 'Conteúdo não encontrado no catálogo.' })

  const [libQ, notesQ] = await Promise.all([
    q(req.userId, `SELECT id, title, status, difficulty, capo, tuning, rhythm_pattern, difficulty_auto, practice_seconds
                   FROM songs WHERE user_id = $1 AND catalog_song_id = $2`, [req.userId, id]),
    q(req.userId, `SELECT id, body, created_at FROM content_notes
                   WHERE user_id = $1 AND target_id = $2 ORDER BY created_at DESC`, [req.userId, id]),
  ])

  if (famous && !work) {
    return res.json({
      work: {
        id: famous.id, title: famous.title, artist: famous.artist, artistSlug: famous.slug,
        kind: 'riff', year: famous.year, techniques: famous.techniques,
        tab: null, tabAvailable: false,
        rightsNote: 'Obra protegida por direitos de autor: o FretFlow não inclui a tablatura. Podes escrever a tua própria transcrição no editor.',
        note: famous.note,
      },
      inLibrary: null,
      notes: notesQ.rows,
      difficulty: null,
      related: famous.slug ? { artist: { slug: famous.slug, name: famous.artist } } : null,
    })
  }

  const auto = computeDifficulty({
    chords: work.chords ?? [], techniques: work.techniques ?? [], bpm: work.bpm ?? null,
    kind: work.kind, capo: work.capo ?? null, hasTab: Boolean(work.tab),
  })

  await q(req.userId,
    `INSERT INTO interest_events (user_id, target_type, target_id, event, weight) VALUES ($1,'work',$2,'view',1)`,
    [req.userId, id])

  res.json({
    work: {
      ...workSummary(work),
      about: work.about ?? null,
      tab: work.tab ?? null,
      tabAvailable: Boolean(work.tab),
      rhythm: work.rhythm ?? null,
      scale: work.scale ?? null,
      tonality: work.tonality ?? work.key ?? null,
      position: work.position ?? null,
    },
    artist: author ? { slug: author.slug, name: author.name, genres: author.genres, about: author.about, followed: false } : null,
    inLibrary: libQ.rows[0] ?? null,
    notes: notesQ.rows,
    difficulty: { ...auto, verified: Boolean(work.verified) },
  })
}))

// ─────────────────────────────────────────────────────────── coleções dinâmicas
router.get('/collections', wrap(async (req, res) => {
  const [libQ, linksQ] = await Promise.all([
    q(req.userId, 'SELECT catalog_song_id, status, catalog_artist_slug FROM songs WHERE user_id = $1', [req.userId]),
    q(req.userId, 'SELECT slug FROM artist_links WHERE user_id = $1 AND is_favorite', [req.userId]),
  ])
  const favourites = new Set(linksQ.rows.map((r) => r.slug))
  const inLib = new Set(libQ.rows.map((r) => r.catalog_song_id).filter(Boolean))

  const collections = COLLECTIONS.map((c) => {
    const { works } = collectionWorks(c.id)
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      count: works.length,
      preview: works.slice(0, 6).map((w) => workSummary(w, { inLibrary: inLib.has(w.id) })),
    }
  })

  // Coleções personalizadas: só aparecem quando há sinal suficiente.
  const personal = []
  if (favourites.size) {
    const favWorks = ALL_WORKS.filter((w) => favourites.has(w.artistSlug))
    if (favWorks.length) {
      personal.push({
        id: 'meus-artistas', name: 'Dos artistas que segues', description: 'Músicas e riffs dos artistas que marcaste como favoritos.',
        count: favWorks.length, preview: favWorks.slice(0, 6).map((w) => workSummary(w, { inLibrary: inLib.has(w.id) })),
      })
    }
  }
  const learning = ALL_WORKS.filter((w) => libQ.rows.some((s) => s.catalog_song_id === w.id && s.status === 'learning'))
  if (learning.length) {
    personal.push({
      id: 'em-aprendizagem', name: 'O que estás a aprender', description: 'Da tua biblioteca, para retomares hoje.',
      count: learning.length, preview: learning.map((w) => workSummary(w)),
    })
  }

  res.json({ collections: [...personal, ...collections] })
}))

router.get('/collections/:id', wrap(async (req, res) => {
  if (req.params.id === 'meus-artistas') {
    const linksQ = await q(req.userId, 'SELECT slug FROM artist_links WHERE user_id = $1 AND is_favorite', [req.userId])
    const slugs = new Set(linksQ.rows.map((r) => r.slug))
    const works = ALL_WORKS.filter((w) => slugs.has(w.artistSlug))
    return res.json({ collection: { id: 'meus-artistas', name: 'Dos artistas que segues', description: 'Músicas e riffs dos artistas que segues.' }, works: works.map((w) => workSummary(w)) })
  }
  if (req.params.id === 'em-aprendizagem') {
    const libQ = await q(req.userId, `SELECT id, title, artist, status, catalog_song_id FROM songs
                                    WHERE user_id = $1 AND status = 'learning'`, [req.userId])
    return res.json({
      collection: { id: 'em-aprendizagem', name: 'O que estás a aprender', description: 'Da tua biblioteca.' },
      works: libQ.rows.map((s) => ({ id: s.catalog_song_id ?? s.id, title: s.title, artist: s.artist, kind: 'song', libraryId: s.id, inLibrary: true })),
    })
  }
  const { collection, works } = collectionWorks(req.params.id)
  if (!collection) return res.status(404).json({ error: 'Coleção não encontrada.' })
  res.json({ collection, works: works.map((w) => workSummary(w)) })
}))

// ─────────────────────────────────────────────────────────── ritmos e dedilhados
router.get('/rhythms', wrap(async (_req, res) => {
  res.json({
    rhythms: RHYTHMS.map((r) => ({
      id: r.id, name: r.name, kind: r.kind, time: r.time, bpm: r.bpm,
      pattern: r.pattern, accents: r.accents, about: r.about,
    })),
  })
}))

// ─────────────────────────────────────────────────────────── pesquisa global
router.get('/search', wrap(async (req, res) => {
  const term = str(req.query.q, 'Pesquisa', { max: 80 }) ?? ''
  if (!term.trim()) return res.json({ query: '', groups: [] })

  const [chordQ, libQ, linksQ] = await Promise.all([
    q(req.userId, `SELECT id, name, category FROM chords WHERE lower(name) LIKE $1 ORDER BY length(name), name LIMIT 8`,
      [`%${term.toLowerCase()}%`]),
    q(req.userId, `SELECT id, title, artist, status FROM songs WHERE user_id = $1 AND (title ILIKE $2 OR coalesce(artist,'') ILIKE $2) LIMIT 8`,
      [req.userId, `%${term}%`]),
    q(req.userId, 'SELECT slug, display_name FROM artist_links WHERE user_id = $1', [req.userId]),
  ])

  const artists = searchArtists(term, 6).map((a) => ({ ...a, followed: linksQ.rows.some((l) => l.slug === a.slug) }))
  const works = searchWorks(term, { limit: 10 })
  const scaleHits = Object.keys((await import('../../../shared/music.mjs')).SCALES)
    .filter((k) => normalizeSearch(k).includes(normalizeSearch(term)))
    .slice(0, 4)
  const rhythmHits = RHYTHMS.filter((r) => normalizeSearch(r.name).includes(normalizeSearch(term))).slice(0, 4)
  const exerciseHits = ORIGINAL_EXERCISES.filter((e) => normalizeSearch(e.title).includes(normalizeSearch(term))).slice(0, 4)

  const groups = []
  if (artists.length) groups.push({ type: 'artist', label: 'Artistas', items: artists })
  if (works.length) groups.push({ type: 'work', label: 'Músicas, riffs e solos', items: works.map((w) => workSummary(w)) })
  if (libQ.rows.length) groups.push({
    type: 'library', label: 'Na tua biblioteca',
    items: libQ.rows.map((s) => ({ id: s.id, title: s.title, artist: s.artist, status: s.status, href: `/songs/${s.id}` })),
  })
  if (chordQ.rows.length) groups.push({
    type: 'chord', label: 'Acordes',
    items: chordQ.rows.map((c) => ({ id: c.id, name: c.name, category: c.category, href: `/chords/${encodeURIComponent(c.id)}` })),
  })
  if (scaleHits.length) groups.push({
    type: 'scale', label: 'Escalas',
    items: scaleHits.map((s) => ({ id: s, name: s, href: `/tools?tab=play&scale=${encodeURIComponent(s)}` })),
  })
  if (rhythmHits.length) groups.push({
    type: 'rhythm', label: 'Ritmos',
    items: rhythmHits.map((r) => ({ id: r.id, name: r.name, href: `/rhythms?p=${r.id}` })),
  })
  if (exerciseHits.length) groups.push({
    type: 'exercise', label: 'Exercícios',
    items: exerciseHits.map((e) => ({ id: e.id, name: e.title, href: `/works/${e.id}` })),
  })

  await q(req.userId,
    `INSERT INTO interest_events (user_id, target_type, target_id, event, weight) VALUES ($1,'work',$2,'search',1)`,
    [req.userId, `q:${term.slice(0, 60)}`])

  res.json({ query: term, groups })
}))

// ─────────────────────────────────────────────────────────── catálogo editorial
router.get('/catalog', wrap(async (_req, res) => {
  res.json({
    artists: ARTISTS.length,
    works: ALL_WORKS.length,
    publicDomain: PUBLIC_DOMAIN_PIECES.length,
    originals: ORIGINAL_EXERCISES.length,
    famousRiffs: FAMOUS_RIFFS.length,
    rhythms: RHYTHMS.length,
    levelRange: LEVEL_RANGE,
  })
}))

export default router

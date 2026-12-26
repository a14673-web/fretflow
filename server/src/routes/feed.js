import { Router } from 'express'
import { q } from '../db.js'
import { wrap } from '../lib/http.js'
import { computeDifficulty } from '../lib/difficulty.js'
import {
  ALL_WORKS, ARTIST_INDEX, COLLECTIONS, FAMOUS_RIFFS, RHYTHMS, ORIGINAL_EXERCISES,
  PUBLIC_DOMAIN_PIECES, similarArtists, collectionWorks,
} from '../content/artists.mjs'

const router = Router()

const LEVEL_RANGE = { beginner: [1, 2], elementary: [1, 2], intermediate: [2, 3], advanced: [3, 5] }

function card(work, reason, extra = {}) {
  return {
    id: work.id,
    title: work.title,
    artist: work.artist,
    artistSlug: work.artistSlug ?? null,
    kind: work.kind ?? 'song',
    genres: work.genres ?? [],
    year: work.year ?? null,
    reason: reason ?? null,
    techniques: work.techniques ?? [],
    publicDomain: Boolean(work.publicDomain),
    hasTab: Boolean(work.tab),
    ...extra,
  }
}

/**
 * Ecrã "Feito para ti": todas as linhas são calculadas a partir de dados reais
 * (artistas seguidos, biblioteca, géneros, competências, feedback e histórico).
 * Cada cartão traz a razão que o justifica — nada é aleatório.
 */
router.get('/', wrap(async (req, res) => {
  const userId = req.userId
  const [profileQ, linksQ, songsQ, chordQ, dismissQ, viewQ, sessQ] = await Promise.all([
    q(userId, 'SELECT * FROM profiles WHERE user_id = $1', [userId]),
    q(userId, 'SELECT slug, display_name, source, is_favorite, weight FROM artist_links WHERE user_id = $1 ORDER BY weight DESC', [userId]),
    q(userId, `SELECT id, title, artist, status, difficulty, catalog_song_id, catalog_artist_slug,
                      last_practiced_at, practice_seconds, is_favorite, created_at, chords, techniques, bpm, capo, tuning
                 FROM songs WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
    q(userId, `SELECT c.name, coalesce(cs.status,'none') AS status
                 FROM chords c JOIN chord_user_state cs ON cs.chord_id = c.id AND cs.user_id = $1
                WHERE cs.status <> 'none'`, [userId]),
    q(userId, `SELECT target_type, target_id FROM interest_events
                WHERE user_id = $1 AND event = 'dismiss' AND created_at > now() - interval '120 days'`, [userId]),
    q(userId, `SELECT target_type, target_id, count(*) AS n, max(created_at) AS last
                 FROM interest_events WHERE user_id = $1 AND event = 'view'
                GROUP BY 1,2`, [userId]),
    q(userId, `SELECT id, started_at, duration_seconds, focus FROM practice_sessions
                WHERE user_id = $1 ORDER BY started_at DESC LIMIT 1`, [userId]),
  ])

  const profile = profileQ.rows[0] ?? { level: 'beginner', favorite_genres: [], known_chords: [], known_techniques: [] }
  const links = linksQ.rows
  const songs = songsQ.rows
  const dismissed = new Set(dismissQ.rows.map((r) => `${r.target_type}:${r.target_id}`))
  const viewCount = new Map(viewQ.rows.map((r) => [`${r.target_type}:${r.target_id}`, r.n]))
  const favGenres = new Set(profile.favorite_genres ?? [])
  const knownChords = new Set([...(profile.known_chords ?? []), ...chordQ.rows.filter((c) => c.status === 'mastered').map((c) => c.name)])
  const knownTech = new Set((profile.known_techniques ?? []).map((t) => t.toLowerCase()))
  const [lo, hi] = LEVEL_RANGE[profile.level] ?? [1, 3]

  const followedSlugs = links.filter((l) => l.is_favorite && l.slug).map((l) => l.slug)
  const manualNames = links.filter((l) => !l.slug).map((l) => l.display_name.toLowerCase())
  const libraryArtists = new Set(songs.map((s) => s.catalog_artist_slug).filter(Boolean))
  const libraryArtistNames = new Set(songs.map((s) => (s.artist ?? '').toLowerCase()))
  const similarSlugs = new Set(followedSlugs.flatMap((s) => similarArtists(s).map((a) => a.slug)))

  const inLibrary = new Set(songs.map((s) => s.catalog_song_id).filter(Boolean))
  const learning = songs.filter((s) => s.status === 'learning')

  // ── pontuação de afinidade por obra do catálogo
  function scoreWork(work) {
    let score = 0
    const reasons = []
    const slug = work.artistSlug
    if (slug && followedSlugs.includes(slug)) { score += 12; reasons.push(`De ${work.artist}, que segues.`) }
    else if (slug && similarSlugs.has(slug)) { score += 6; reasons.push(`${work.artist} é próximo de artistas que segues.`) }
    else if (slug && libraryArtists.has(slug)) { score += 5; reasons.push(`Já tens ${work.artist} na biblioteca.`) }
    else if (manualNames.includes((work.artist ?? '').toLowerCase())) { score += 4; reasons.push(`${work.artist} está na tua lista de artistas.`) }

    const genreHit = (work.genres ?? []).find((g) => favGenres.has(g))
    if (genreHit) { score += 4; reasons.push(`Género que escolheste: ${genreHit}.`) }

    const techHit = (work.techniques ?? []).find((t) => knownTech.has(t.toLowerCase()))
    if (techHit) { score += 2; reasons.push(`Usa ${techHit}, técnica que já conheces.`) }

    const auto = computeDifficulty({
      chords: work.chords ?? [], techniques: work.techniques ?? [], bpm: work.bpm ?? null,
      kind: work.kind, capo: work.capo ?? null, hasTab: Boolean(work.tab),
    })
    if (auto.level != null) {
      if (auto.level >= lo && auto.level <= hi) { score += 5; reasons.push(`Dificuldade ${auto.label.toLowerCase()} — dentro do teu nível.`) }
      else if (auto.level > hi + 1) { score -= 6 }
    }
    const chordHit = (work.chords ?? []).filter((c) => knownChords.has(c))
    if (chordHit.length) { score += Math.min(4, chordHit.length); reasons.push(`Usa acordes que já tocas: ${chordHit.slice(0, 3).join(', ')}.`) }

    const views = viewCount.get(`work:${work.id}`) ?? 0
    if (views > 0) score += Math.min(3, views)

    return { score, reasons, auto }
  }

  const candidates = ALL_WORKS
    .filter((w) => !dismissed.has(`work:${w.id}`))
    .filter((w) => !inLibrary.has(w.id))
    .map((w) => ({ work: w, ...scoreWork(w) }))
    .sort((a, b) => b.score - a.score)

  const hasSignal = followedSlugs.length > 0 || songs.length > 0 || favGenres.size > 0

  const sections = []

  // 1. Feito para ti — mix principal
  if (hasSignal) {
    const mix = candidates.filter((c) => c.score > 0).slice(0, 10)
    if (mix.length) {
      sections.push({
        id: 'made-for-you',
        title: 'Feito para ti',
        subtitle: followedSlugs.length
          ? `Com base em ${links.filter((l) => l.is_favorite).slice(0, 3).map((l) => l.display_name).join(', ')}${links.filter((l) => l.is_favorite).length > 3 ? ' e outros' : ''}`
          : 'Com base nos teus géneros e na tua biblioteca',
        layout: 'row',
        items: mix.map((c) => card(c.work, c.reasons[0], {
          difficulty: c.auto.level ? { level: c.auto.level, label: c.auto.label } : null,
        })),
      })
    }
  }

  // 2. Dos artistas que segues (por artista)
  const followedArtists = followedSlugs.map((s) => ARTIST_INDEX.get(s)).filter(Boolean)
  if (followedArtists.length) {
    const artist = followedArtists[0]
    const works = [...artist.songs]
      .map((s) => ({ ...s, artist: artist.name, artistSlug: artist.slug, genres: artist.genres, kind: s.kind ?? 'song' }))
      .filter((w) => !dismissed.has(`work:${w.id}`))
      .slice(0, 10)
    sections.push({
      id: 'from-your-artists',
      title: `De ${artist.name}`,
      subtitle: followedArtists.length > 1 ? `Também segues ${followedArtists.slice(1, 3).map((a) => a.name).join(', ')}` : artist.genres.join(' · '),
      layout: 'row',
      href: `/artists/${artist.slug}`,
      items: works.map((w) => card(w, `Artista que segues · ${artist.genres[0]}`, {
        inLibrary: inLibrary.has(w.id),
      })),
    })
  }

  // 3. Artistas semelhantes aos que segues
  const similarPicks = [...similarSlugs]
    .filter((s) => !followedSlugs.includes(s))
    .map((s) => ARTIST_INDEX.get(s))
    .filter(Boolean)
    .filter((a) => !dismissed.has(`artist:${a.slug}`))
    .slice(0, 8)
  if (similarPicks.length) {
    sections.push({
      id: 'similar-artists',
      title: 'Artistas semelhantes',
      subtitle: 'Próximos musicalmente dos que segues',
      layout: 'artist-row',
      items: similarPicks.map((a) => ({
        slug: a.slug, name: a.name, genres: a.genres, era: a.era, country: a.country,
        songCount: a.songs.length,
        reason: `Semelhante a ${followedArtists.filter((f) => f.similar?.includes(a.slug)).map((f) => f.name).join(', ') || 'artistas que segues'}`,
      })),
    })
  }

  // 4. Continua a aprender
  if (learning.length) {
    sections.push({
      id: 'continue',
      title: 'Continua a aprender',
      subtitle: 'Músicas da tua biblioteca em progresso',
      layout: 'row',
      items: learning.slice(0, 10).map((s) => ({
        id: s.catalog_song_id ?? s.id,
        libraryId: s.id,
        title: s.title,
        artist: s.artist,
        kind: 'song',
        href: `/songs/${s.id}`,
        difficulty: s.difficulty ? { level: s.difficulty, label: ['', 'Muito fácil', 'Fácil', 'Intermédia', 'Difícil', 'Muito difícil'][s.difficulty] } : null,
        reason: s.last_practiced_at ? 'Em aprendizagem' : 'Ainda sem sessões registadas',
      })),
    })
  }

  // 5. Descobre guitarra: riffs + solos + músicas completas
  const riffs = [
    ...FAMOUS_RIFFS.map((r) => ({ ...r, kind: 'riff', genres: [] })),
    ...ALL_WORKS.filter((w) => w.kind === 'riff'),
  ]
  const seenRiff = new Set()
  const riffCards = riffs
    .filter((r) => (seenRiff.has(r.title) ? false : seenRiff.add(r.title)))
    .filter((r) => !dismissed.has(`work:${r.id}`))
    .slice(0, 10)
    .map((r) => card({ ...r, artist: r.artist, kind: 'riff' }, 'Riff popular', { hasTab: Boolean(r.tab) }))

  if (riffCards.length) {
    sections.push({
      id: 'riffs', title: 'Riffs para aprender', subtitle: 'Excerto curto, resultado rápido', layout: 'row', href: '/riffs', items: riffCards,
    })
  }

  const solos = ALL_WORKS.filter((w) => w.kind === 'solo')
  if (solos.length) {
    sections.push({
      id: 'solos', title: 'Solos e estudos', subtitle: 'Com tablatura quando disponível', layout: 'row', href: '/solos',
      items: solos.slice(0, 10).map((w) => card(w, w.publicDomain ? 'Domínio público · tablatura disponível' : 'Solo', { hasTab: Boolean(w.tab) })),
    })
  }

  const songsOnly = ALL_WORKS.filter((w) => w.kind === 'song')
  if (songsOnly.length) {
    sections.push({
      id: 'full-songs', title: 'Músicas completas', subtitle: 'Acordes, estrutura e prática', layout: 'row', href: '/songs-catalog',
      items: songsOnly.slice(0, 10).map((w) => card(w, 'Canção completa', { verified: Boolean(w.verified) })),
    })
  }

  // 6. Adequado ao teu nível (só com dificuldade calculada)
  const levelPicks = candidates
    .filter((c) => c.auto.level != null && c.auto.level >= lo && c.auto.level <= hi)
    .slice(0, 10)
  if (levelPicks.length) {
    sections.push({
      id: 'your-level', title: `Ao teu nível (${profile.level})`, subtitle: 'Dificuldade calculada a partir dos dados da obra',
      layout: 'row',
      items: levelPicks.map((c) => card(c.work, `${c.auto.label} · ${c.auto.factors[0] ?? 'dados verificados'}`, {
        difficulty: { level: c.auto.level, label: c.auto.label },
      })),
    })
  }

  // 7. Coleções
  sections.push({
    id: 'collections',
    title: 'Coleções',
    subtitle: 'Listas editoriais e dinâmicas',
    layout: 'collection-grid',
    items: COLLECTIONS.map((c) => {
      const { works } = collectionWorks(c.id)
      return { id: c.id, name: c.name, description: c.description, count: works.length, href: `/collections/${c.id}` }
    }),
  })

  // 8. Ritmos e dedilhados
  sections.push({
    id: 'rhythms', title: 'Ritmos e dedilhados', subtitle: 'Padrões com setas e reprodução', layout: 'row', href: '/rhythms',
    items: RHYTHMS.slice(0, 8).map((r) => ({
      id: r.id, title: r.name, artist: `${r.time} · ${r.bpm} BPM`, kind: 'rhythm',
      pattern: r.pattern, reason: r.about?.slice(0, 80), href: `/rhythms?p=${r.id}`,
    })),
  })

  res.json({
    profile: { level: profile.level, genres: [...favGenres], followedArtists: links.filter((l) => l.is_favorite).map((l) => ({ slug: l.slug, name: l.display_name, recognized: Boolean(l.slug) })) },
    hasSignal,
    emptyState: hasSignal ? null : {
      title: 'Escolhe artistas para personalizar',
      body: 'Ainda não há sinal suficiente. Segue artistas ou adiciona músicas à biblioteca para as recomendações deixarem de ser genéricas.',
      action: { label: 'Escolher artistas', href: '/settings#artists' },
    },
    stats: {
      library: songs.length,
      learning: learning.length,
      followed: links.length,
      lastSession: sessQ.rows[0] ?? null,
      catalogWorks: ALL_WORKS.length,
      originals: ORIGINAL_EXERCISES.length,
      publicDomain: PUBLIC_DOMAIN_PIECES.length,
    },
    sections,
  })
}))

export default router

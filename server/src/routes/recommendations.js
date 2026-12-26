import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, enumValue } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'
import { DISCOVERY_CATALOG } from '../content/catalog.mjs'

const router = Router()

const LEVEL_CEILING = { beginner: 2, elementary: 2, intermediate: 3, advanced: 5 }
const LEVEL_FLOOR = { beginner: 1, elementary: 1, intermediate: 2, advanced: 3 }

function daysSince(dateStr) {
  if (!dateStr) return null
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 864e5)
}

/**
 * Motor de recomendações por regras: usa apenas dados reais do utilizador.
 * Cada sugestão traz a razão explícita que a justifica.
 */
router.get('/', wrap(async (req, res) => {
  const userId = req.userId
  const [profileQ, songsQ, skillsQ, chordQ, feedbackQ, goalsQ] = await Promise.all([
    q(userId, 'SELECT * FROM profiles WHERE user_id = $1', [userId]),
    q(userId, `SELECT id, title, artist, status, difficulty, chords, techniques, genre, bpm, capo,
                 last_practiced_at, is_favorite, created_at, practice_seconds
               FROM songs WHERE user_id = $1`, [userId]),
    q(userId, 'SELECT * FROM skills WHERE user_id = $1', [userId]),
    q(userId, `SELECT c.id, c.name, c.difficulty, coalesce(cs.status,'none') AS status,
                 coalesce(cs.is_favorite,false) AS favorite
               FROM chords c LEFT JOIN chord_user_state cs ON cs.chord_id = c.id AND cs.user_id = $1`, [userId]),
    q(userId, `SELECT target_key, vote FROM recommendation_feedback
               WHERE user_id = $1 AND created_at > now() - interval '90 days'`, [userId]),
    q(userId, `SELECT id, title, category, status, metric, target_value, current_value FROM goals
               WHERE user_id = $1 AND status = 'active'`, [userId]),
  ])

  const profile = profileQ.rows[0] ?? { level: 'beginner', known_chords: [], known_techniques: [], favorite_genres: [], favorite_artists: [] }
  const songs = songsQ.rows
  const skills = skillsQ.rows
  const chordMap = new Map(chordQ.rows.map((c) => [c.id, c]))
  const votes = new Map(feedbackQ.rows.map((f) => [f.target_key, f.vote]))
  const ceiling = LEVEL_CEILING[profile.level] ?? 2
  const floor = LEVEL_FLOOR[profile.level] ?? 1

  const knownChords = new Set([
    ...(profile.known_chords ?? []),
    ...chordQ.rows.filter((c) => c.status === 'mastered').map((c) => c.name),
  ])
  const practicedChords = new Set(chordQ.rows.filter((c) => c.status === 'practicing').map((c) => c.name))
  const masteredSkills = new Set(skills.filter((s) => s.status === 'mastered').map((s) => s.name.toLowerCase()))
  const knownTechniques = new Set([
    ...(profile.known_techniques ?? []).map((t) => t.toLowerCase()),
    ...skills.filter((s) => s.status !== 'consulted').map((s) => s.name.toLowerCase()),
  ])
  const notVoted = (key) => votes.get(key) !== 'dislike' && votes.get(key) !== 'skip'

  const items = []

  // 1. Próximas músicas da biblioteca
  for (const song of songs) {
    if (!['want', 'paused'].includes(song.status)) continue
    if (!notVoted(`song:${song.id}`)) continue
    const songChords = song.chords ?? []
    const missing = songChords.filter((c) => !knownChords.has(c) && !practicedChords.has(c))
    const reasons = []
    let score = 0
    if (song.difficulty && song.difficulty <= ceiling && song.difficulty >= floor) {
      reasons.push(`Dificuldade ${song.difficulty}/5 está dentro do teu nível (${profile.level}).`)
      score += 3
    } else if (song.difficulty && song.difficulty > ceiling) {
      reasons.push(`Dificuldade ${song.difficulty}/5 está acima do teu nível — talvez ainda seja cedo.`)
      score -= 3
    } else {
      reasons.push('Dificuldade ainda não registada — considera avaliá-la depois da primeira sessão.')
    }
    if (songChords.length && missing.length === 0) {
      reasons.push(`Todos os acordes (${songChords.join(', ')}) já estão na tua lista de conhecidos.`)
      score += 4
    } else if (songChords.length && missing.length <= 2) {
      reasons.push(`Faltam apenas ${missing.length} acorde(s): ${missing.join(', ')}.`)
      score += 2
    }
    if (song.genre && (profile.favorite_genres ?? []).includes(song.genre)) {
      reasons.push(`Género favorito: ${song.genre}.`)
      score += 2
    }
    if (song.artist && (profile.favorite_artists ?? []).includes(song.artist)) {
      reasons.push(`Artista favorito: ${song.artist}.`)
      score += 2
    }
    if (song.status === 'want') score += 1
    if ((song.practice_seconds ?? 0) > 0) {
      reasons.push('Já praticaste esta música antes — retomar é mais fácil.')
      score += 1
    }
    items.push({
      key: `song:${song.id}`,
      kind: 'library',
      title: song.title,
      subtitle: song.artist || 'Sem artista',
      reason: reasons[0],
      reasons,
      score,
      meta: { songId: song.id, status: song.status, difficulty: song.difficulty, chords: songChords },
      actions: [{ label: 'Abrir música', href: `/songs/${song.id}` }, { label: 'Marcar como a aprender', action: 'set-learning', songId: song.id }],
    })
  }

  // 2. Consolidar o que está em aprendizagem
  for (const song of songs.filter((s) => s.status === 'learning')) {
    if (!notVoted(`focus:${song.id}`)) continue
    const days = daysSince(song.last_practiced_at)
    const reasons = []
    let score = 4
    if (days === null) {
      reasons.push('Está marcada como “a aprender” mas nunca foi praticada numa sessão registada.')
      score += 3
    } else if (days >= 7) {
      reasons.push(`Não praticas esta música há ${days} dias.`)
      score += Math.min(days, 14) / 2
    } else {
      reasons.push(`Praticaste há ${days} dia(s) — bom momento para consolidar uma secção.`)
    }
    if (song.is_favorite) { reasons.push('Está nos teus favoritos.'); score += 1 }
    items.push({
      key: `focus:${song.id}`,
      kind: 'focus',
      title: song.title,
      subtitle: song.artist || 'Sem artista',
      reason: reasons[0],
      reasons,
      score,
      meta: { songId: song.id, daysSincePractice: days },
      actions: [{ label: 'Praticar agora', href: `/songs/${song.id}?tab=pratica` }],
    })
  }

  // 3. Acordes que desbloqueiam músicas da biblioteca
  const chordDemand = new Map()
  for (const song of songs) {
    for (const chord of song.chords ?? []) {
      if (!chordMap.has(chord)) continue
      if (knownChords.has(chord)) continue
      const entry = chordDemand.get(chord) ?? { chord, songs: [], count: 0 }
      entry.songs.push(song.title)
      entry.count += 1
      chordDemand.set(chord, entry)
    }
  }
  for (const entry of [...chordDemand.values()].sort((a, b) => b.count - a.count).slice(0, 6)) {
    const info = chordMap.get(entry.chord)
    if (!notVoted(`chord:${entry.chord}`)) continue
    const reasons = [`Aparece em ${entry.count} música(s) da tua biblioteca: ${entry.songs.slice(0, 3).join(', ')}.`]
    if (practicedChords.has(entry.chord)) reasons.push('Já o marcaste como “em treino”.')
    if (info?.difficulty <= 2) reasons.push('É um acorde de dificuldade baixa — bom próximo passo.')
    items.push({
      key: `chord:${entry.chord}`,
      kind: 'chord',
      title: `Aprender ${entry.chord}`,
      subtitle: info ? `${info.name} · dificuldade ${info.difficulty}/5` : 'Acorde',
      reason: reasons[0],
      reasons,
      score: 2 + entry.count + (practicedChords.has(entry.chord) ? 2 : 0),
      meta: { chordId: entry.chord },
      actions: [{ label: 'Ver diagrama', href: `/chords/${encodeURIComponent(entry.chord)}` }],
    })
  }

  // 4. Competências técnicas em falta
  const techniqueDemand = new Map()
  for (const song of songs) {
    for (const tech of song.techniques ?? []) {
      if (knownTechniques.has(tech.toLowerCase()) || masteredSkills.has(tech.toLowerCase())) continue
      const entry = techniqueDemand.get(tech) ?? { tech, songs: [] }
      entry.songs.push(song.title)
      techniqueDemand.set(tech, entry)
    }
  }
  for (const entry of [...techniqueDemand.values()].slice(0, 4)) {
    if (!notVoted(`technique:${entry.tech}`)) continue
    items.push({
      key: `technique:${entry.tech}`,
      kind: 'technique',
      title: `Treinar ${entry.tech}`,
      subtitle: `Necessária em ${entry.songs.length} música(s) da biblioteca`,
      reason: `A técnica “${entry.tech}” aparece em ${entry.songs.slice(0, 2).join(' e ')} mas ainda não está marcada como treinada.`,
      reasons: [`Usada em: ${entry.songs.slice(0, 4).join(', ')}.`],
      score: 2 + entry.songs.length,
      meta: { technique: entry.tech },
      actions: [{ label: 'Pedir exercício ao professor', href: `/learn?q=${encodeURIComponent(entry.tech)}` }],
    })
  }

  // 5. Catálogo de domínio público
  for (const piece of DISCOVERY_CATALOG) {
    if (!notVoted(`catalog:${piece.id}`)) continue
    if (piece.difficulty > ceiling + 1) continue
    if (piece.genre === 'Técnica' && songs.length > 6) continue
    const reasons = []
    let score = 0
    if (piece.difficulty <= ceiling) { reasons.push(`Dificuldade ${piece.difficulty}/5 adequada ao teu nível.`); score += 2 }
    const overlap = (piece.chords ?? []).filter((c) => knownChords.has(c))
    if (overlap.length) { reasons.push(`Usa acordes que já conheces: ${overlap.join(', ')}.`); score += overlap.length }
    if ((profile.favorite_genres ?? []).includes(piece.genre)) { reasons.push(`Género favorito: ${piece.genre}.`); score += 2 }
    if (reasons.length === 0) reasons.push(`Peça de ${piece.era.toLowerCase()} com progressão explícita — boa para explorar.`)
    items.push({
      key: `catalog:${piece.id}`,
      kind: 'catalog',
      title: piece.title,
      subtitle: `${piece.credit} · ${piece.key}`,
      reason: reasons[0],
      reasons,
      score,
      meta: { catalogId: piece.id, difficulty: piece.difficulty, chords: piece.chords },
      actions: [{ label: 'Ver no Explorar', href: `/explore?piece=${piece.id}` }],
    })
  }

  // Sem dados suficientes → estado inicial honesto
  const hasData = songs.length > 0 || skills.length > 0
  items.sort((a, b) => b.score - a.score)
  res.json({
    ready: hasData,
    level: profile.level,
    message: hasData ? null : 'Ainda não há dados suficientes para recomendar. Adiciona músicas à biblioteca ou completa o perfil para começar a receber sugestões justificadas.',
    goals: goalsQ.rows,
    items: items.slice(0, 14),
  })
}))

router.post('/feedback', wrap(async (req, res) => {
  const targetKey = str(req.body?.targetKey, 'Alvo', { required: true, max: 200 })
  const vote = enumValue(req.body?.vote, ['like', 'dislike', 'done', 'skip'], 'Voto')
  const reason = str(req.body?.reason, 'Motivo', { max: 300 })
  await q(req.userId,
    'INSERT INTO recommendation_feedback (user_id, target_key, vote, reason) VALUES ($1,$2,$3,$4)',
    [req.userId, targetKey, vote, reason])
  await logEvent(req.userId, 'recommendation.feedback', { label: `Feedback: ${vote}`, payload: { targetKey } })
  res.status(201).json({ ok: true })
}))

export default router

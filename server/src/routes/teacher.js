import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, int } from '../lib/http.js'
import { TEACHER_TOPICS, matchTopics } from '../content/teacher.mjs'

const router = Router()

router.get('/topics', wrap(async (req, res) => {
  res.json({
    topics: TEACHER_TOPICS.map((t) => ({ id: t.id, title: t.title, category: t.category })),
    engine: 'rules',
    note: 'Professor baseado em regras musicais verificadas. Não existe integração de IA generativa activa nesta instalação.',
  })
}))

router.get('/topics/:id', wrap(async (req, res) => {
  const topic = TEACHER_TOPICS.find((t) => t.id === req.params.id)
  if (!topic) return res.status(404).json({ error: 'Tópico não encontrado.' })
  const context = await buildContext(req.userId, topic)
  res.json({ topic, context, engine: 'rules' })
}))

router.post('/ask', wrap(async (req, res) => {
  const question = str(req.body?.question, 'Pergunta', { max: 400 }) ?? ''
  const topicId = str(req.body?.topicId, 'Tópico', { max: 60 })
  let topic = topicId ? TEACHER_TOPICS.find((t) => t.id === topicId) : null
  let alternatives = []
  if (!topic) {
    const matches = matchTopics(question, 4)
    topic = matches[0] ?? null
    alternatives = matches.slice(1).map((t) => ({ id: t.id, title: t.title }))
  }
  if (!topic) {
    return res.json({
      engine: 'rules',
      matched: false,
      answer: 'Não tenho um tópico verificado para essa pergunta. O professor desta instalação funciona com regras musicais e não gera texto livre. Experimenta um destes temas ou consulta a biblioteca de teoria.',
      alternatives: TEACHER_TOPICS.slice(0, 8).map((t) => ({ id: t.id, title: t.title, category: t.category })),
    })
  }
  const context = await buildContext(req.userId, topic)
  res.json({ engine: 'rules', matched: true, topic, context, alternatives, question })
}))

/** Adapta a lição ao nível real e liga-a à biblioteca do utilizador. */
async function buildContext(userId, topic) {
  const [profileQ, skillsQ, songsQ] = await Promise.all([
    q(userId, 'SELECT level, known_chords, known_techniques, struggles, daily_goal_minutes FROM profiles WHERE user_id = $1', [userId]),
    q(userId, 'SELECT name, status FROM skills WHERE user_id = $1', [userId]),
    q(userId, `SELECT id, title, artist, status, chords, techniques FROM songs WHERE user_id = $1`, [userId]),
  ])
  const profile = profileQ.rows[0] ?? { level: 'beginner', known_chords: [], known_techniques: [], struggles: [], daily_goal_minutes: 20 }
  const songs = songsQ.rows
  const relevantSongs = songs.filter((s) => {
    if (topic.relatedChords?.length) return (s.chords ?? []).some((c) => topic.relatedChords.includes(c))
    if (topic.keywords?.some((k) => k.includes('escala'))) return (s.techniques ?? []).some((t) => /escala|solo|improvis/i.test(t))
    return false
  }).slice(0, 5)

  const skillsInTopic = skillsQ.rows.filter((s) =>
    topic.keywords.some((k) => s.name.toLowerCase().includes(k.split(' ')[0])))

  return {
    level: profile.level,
    adaptation: topic.levelAdaptation?.[profile.level] ?? null,
    sessionLength: Math.min(profile.daily_goal_minutes ?? 20, 45),
    knownChords: profile.known_chords ?? [],
    relatedSongs: relevantSongs.map((s) => ({ id: s.id, title: s.title, artist: s.artist, status: s.status })),
    skillsStatus: skillsInTopic,
    struggles: profile.struggles ?? [],
  }
}

export default router

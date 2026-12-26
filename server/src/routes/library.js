import { Router } from 'express'
import { q } from '../db.js'
import { wrap, str, enumValue, uuid, int, notFound } from '../lib/http.js'
import { DISCOVERY_CATALOG, DISCOVERY_FILTERS } from '../content/catalog.mjs'
import { SCALES, PROGRESSIONS, harmonicField, noteIndex, scaleNotes, chordNotes, CHORD_SUFFIX, CHORD_FORMULAS, TUNINGS } from '../../../shared/music.mjs'

const router = Router()

// ------------------------------------------------------------------ explorar
router.get('/explore', wrap(async (req, res) => {
  const search = (str(req.query.search, 'Pesquisa', { max: 120 }) ?? '').toLowerCase()
  const genre = str(req.query.genre, 'Género', { max: 40 })
  const technique = str(req.query.technique, 'Técnica', { max: 60 })
  const difficulty = int(req.query.difficulty, 'Dificuldade', { min: 1, max: 5 })

  let items = DISCOVERY_CATALOG
  if (search) {
    items = items.filter((p) => `${p.title} ${p.credit} ${p.genre} ${(p.chords ?? []).join(' ')} ${(p.techniques ?? []).join(' ')}`
      .toLowerCase().includes(search))
  }
  if (genre) items = items.filter((p) => p.genre === genre)
  if (technique) items = items.filter((p) => (p.techniques ?? []).includes(technique))
  if (difficulty) items = items.filter((p) => p.difficulty === difficulty)

  // dados do utilizador para marcar o que já existe na biblioteca
  const [owned, profile] = await Promise.all([
    q(req.userId, 'SELECT lower(btrim(title)) AS t FROM songs WHERE user_id = $1', [req.userId]),
    q(req.userId, 'SELECT level, favorite_genres FROM profiles WHERE user_id = $1', [req.userId]),
  ])
  const ownedTitles = new Set(owned.rows.map((r) => r.t))
  res.json({
    pieces: items.map((p) => ({
      ...p,
      inLibrary: ownedTitles.has(p.title.trim().toLowerCase()),
      license: 'Domínio público ou exercício original',
    })),
    filters: DISCOVERY_FILTERS,
    level: profile.rows[0]?.level ?? 'beginner',
    note: 'Todo o conteúdo deste catálogo é de domínio público ou original. A dificuldade é uma estimativa do FretFlow, indicada como tal.',
  })
}))

// --------------------------------------------------------------- teoria/escalas
router.get('/theory/scales', wrap(async (req, res) => {
  res.json({
    scales: Object.entries(SCALES).map(([id, s]) => ({
      id, name: s.name, intervals: s.intervals, mood: s.mood,
      degrees: s.intervals.map((i) => ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'][i]),
    })),
    progressions: PROGRESSIONS,
    tunings: Object.entries(TUNINGS).map(([id, t]) => ({ id, ...t })),
  })
}))

router.get('/theory/harmonic-field', wrap(async (req, res) => {
  const root = str(req.query.root, 'Tónica', { max: 4 }) ?? 'C'
  const pc = noteIndex(root)
  if (pc < 0) return res.status(400).json({ error: 'Nota inválida.' })
  const mode = enumValue(req.query.mode, ['major', 'minor'], 'Modo', 'major')
  res.json({ root, mode, field: harmonicField(pc, mode) })
}))

router.get('/theory/scale-notes', wrap(async (req, res) => {
  const root = str(req.query.root, 'Tónica', { max: 4 }) ?? 'C'
  const scale = str(req.query.scale, 'Escala', { max: 30 }) ?? 'major'
  const pc = noteIndex(root)
  if (pc < 0) return res.status(400).json({ error: 'Nota inválida.' })
  if (!SCALES[scale]) return res.status(400).json({ error: 'Escala desconhecida.' })
  res.json({ root, scale, notes: scaleNotes(pc, scale), intervals: SCALES[scale].intervals })
}))

// -------------------------------------------------------- exercícios guardados
router.get('/exercises', wrap(async (req, res) => {
  const params = [req.userId]
  let where = 'user_id = $1'
  if (req.query.kind) { params.push(enumValue(String(req.query.kind), ['improv', 'scale', 'progression', 'rhythm', 'technique', 'ear'], 'Tipo')); where += ` AND kind = $${params.length}` }
  const { rows } = await q(req.userId, `SELECT * FROM exercises WHERE ${where} ORDER BY created_at DESC`, params)
  res.json({ exercises: rows })
}))

router.post('/exercises', wrap(async (req, res) => {
  const b = req.body ?? {}
  const { rows } = await q(req.userId,
    `INSERT INTO exercises (user_id, name, kind, config, notes) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.userId,
      str(b.name, 'Nome', { required: true, max: 120 }),
      enumValue(b.kind, ['improv', 'scale', 'progression', 'rhythm', 'technique', 'ear'], 'Tipo', 'improv'),
      JSON.stringify(b.config ?? {}),
      str(b.notes, 'Notas', { max: 2000 })])
  res.status(201).json({ exercise: rows[0] })
}))

router.delete('/exercises/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const { rowCount } = await q(req.userId, 'DELETE FROM exercises WHERE id = $1 AND user_id = $2', [id, req.userId])
  if (!rowCount) throw notFound('Exercício não encontrado.')
  res.json({ ok: true })
}))

// ------------------------------------------------- base harmónica p/ laboratório
/**
 * Progressão original gerada a partir de graus da escala (sem reproduzir obras
 * protegidas). Devolve acordes com notas reais para o sintetizador do cliente.
 */
router.get('/improv/backing', wrap(async (req, res) => {
  const root = str(req.query.root, 'Tónica', { max: 4 }) ?? 'A'
  const mode = enumValue(req.query.mode, ['major', 'minor'], 'Modo', 'minor')
  const progressionId = str(req.query.progression, 'Progressão', { max: 40 }) ?? 'i-iv-v'
  const bpm = int(req.query.bpm, 'BPM', { min: 40, max: 240, fallback: 80 })
  const pc = noteIndex(root)
  if (pc < 0) return res.status(400).json({ error: 'Nota inválida.' })
  const prog = PROGRESSIONS.find((p) => p.id === progressionId) ?? PROGRESSIONS[0]
  const field = harmonicField(pc, mode)

  const chords = prog.degrees.map((d) => {
    const c = field[d]
    const rootName = c.root
    return {
      degree: c.degree,
      name: c.name,
      root: rootName,
      quality: c.quality,
      notes: chordNotes(noteIndex(rootName), c.quality),
      frets: shapeHint(rootName, c.quality),
    }
  })
  res.json({
    key: root,
    mode,
    bpm,
    progression: prog,
    chords,
    scale: { id: mode === 'minor' ? 'pentatonicMinor' : 'major', notes: scaleNotes(pc, mode === 'minor' ? 'pentatonicMinor' : 'major') },
    origin: 'Progressão gerada por graus da escala — material original.',
  })
}))

/** Indicação de forma no braço para o acorde (primeira posição conhecida). */
function shapeHint(rootName, quality) {
  const id = `${rootName}${CHORD_SUFFIX[quality] ?? ''}`
  return { chordId: id }
}

router.get('/health/content', wrap(async (req, res) => {
  const chords = await q(req.userId, 'SELECT count(*)::int AS n FROM chords', [req.userId])
  res.json({
    chords: chords.rows[0].n,
    formulas: Object.keys(CHORD_FORMULAS).length,
    catalog: DISCOVERY_CATALOG.length,
    scales: Object.keys(SCALES).length,
  })
}))

export default router

import { Router } from 'express'
import { q, tx } from '../db.js'
import { wrap, str, strArray, int, bool, enumValue, uuid, bad, notFound, ApiError } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'
import { TUNINGS, noteToMidi } from '../../../shared/music.mjs'

const router = Router()

const LEVELS = ['beginner', 'elementary', 'intermediate', 'advanced']
const INSTRUMENT_KINDS = ['acoustic', 'electric', 'classical', 'bass', 'twelve_string', 'other']

router.get('/', wrap(async (req, res) => {
  const [profile, instruments, settings] = await Promise.all([
    q(req.userId, 'SELECT * FROM profiles WHERE user_id = $1', [req.userId]),
    q(req.userId, 'SELECT * FROM instruments WHERE user_id = $1 ORDER BY is_default DESC, created_at', [req.userId]),
    q(req.userId, 'SELECT * FROM settings WHERE user_id = $1', [req.userId]),
  ])
  res.json({
    profile: profile.rows[0] ?? null,
    instruments: instruments.rows,
    settings: settings.rows[0] ?? null,
  })
}))

router.put('/', wrap(async (req, res) => {
  const b = req.body ?? {}
  const payload = {
    display_name: str(b.displayName, 'Nome', { max: 80 }),
    level: enumValue(b.level, LEVELS, 'Nível', 'beginner'),
    experience_months: int(b.experienceMonths, 'Meses de experiência', { min: 0, max: 900 }),
    favorite_genres: strArray(b.favoriteGenres, 'Géneros favoritos'),
    favorite_artists: strArray(b.favoriteArtists, 'Artistas favoritos'),
    main_goal: str(b.mainGoal, 'Objetivo principal', { max: 400 }),
    known_chords: strArray(b.knownChords, 'Acordes conhecidos'),
    known_techniques: strArray(b.knownTechniques, 'Técnicas conhecidas'),
    struggles: strArray(b.struggles, 'Dificuldades'),
    daily_goal_minutes: int(b.dailyGoalMinutes, 'Objetivo diário', { min: 1, max: 600, fallback: 20 }),
    onboarded: bool(b.onboarded, false),
  }

  const row = await tx(req.userId, async (client) => {
    const r = await client.query(
      `INSERT INTO profiles (user_id, display_name, level, experience_months, favorite_genres,
         favorite_artists, main_goal, known_chords, known_techniques, struggles, daily_goal_minutes, onboarded)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         level = EXCLUDED.level,
         experience_months = EXCLUDED.experience_months,
         favorite_genres = EXCLUDED.favorite_genres,
         favorite_artists = EXCLUDED.favorite_artists,
         main_goal = EXCLUDED.main_goal,
         known_chords = EXCLUDED.known_chords,
         known_techniques = EXCLUDED.known_techniques,
         struggles = EXCLUDED.struggles,
         daily_goal_minutes = EXCLUDED.daily_goal_minutes,
         onboarded = EXCLUDED.onboarded,
         updated_at = now()
       RETURNING *`,
      [req.userId, payload.display_name, payload.level, payload.experience_months,
        payload.favorite_genres, payload.favorite_artists, payload.main_goal, payload.known_chords,
        payload.known_techniques, payload.struggles, payload.daily_goal_minutes, payload.onboarded],
    )
    if (payload.display_name) {
      await client.query('UPDATE users SET display_name = $1 WHERE id = $2', [payload.display_name, req.userId])
    }
    return r.rows[0]
  })
  await logEvent(req.userId, 'profile.updated', { label: 'Perfil actualizado', payload: { level: payload.level } })
  res.json({ profile: row })
}))

// ------------------------------------------------------------ instrumentos
router.get('/instruments', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    'SELECT * FROM instruments WHERE user_id = $1 ORDER BY is_default DESC, created_at', [req.userId])
  res.json({ instruments: rows })
}))

function instrumentPayload(b) {
  const kind = enumValue(b.kind, INSTRUMENT_KINDS, 'Tipo de instrumento', 'acoustic')
  const stringCount = int(b.stringCount, 'Número de cordas', { min: 4, max: 12, fallback: 6 })
  let tuning = strArray(b.tuning, 'Afinação', { maxItems: 12, maxLen: 8 })
  if (!tuning.length) tuning = TUNINGS.standard.notes.slice(0, stringCount)
  if (tuning.length !== stringCount) throw bad(`A afinação tem de ter ${stringCount} notas (uma por corda).`)
  for (const n of tuning) {
    try { noteToMidi(n) } catch { throw bad(`Nota de afinação inválida: ${n}. Usa o formato E2, A2, D3…`) }
  }
  return {
    name: str(b.name, 'Nome do instrumento', { required: true, max: 80 }),
    kind,
    string_count: stringCount,
    tuning,
    fret_count: int(b.fretCount, 'Número de casas', { min: 5, max: 24, fallback: 12 }),
    is_default: bool(b.isDefault, false),
    notes: str(b.notes, 'Notas', { max: 1000 }),
  }
}

router.post('/instruments', wrap(async (req, res) => {
  const p = instrumentPayload(req.body ?? {})
  const row = await tx(req.userId, async (client) => {
    if (p.is_default) await client.query('UPDATE instruments SET is_default = false WHERE user_id = $1', [req.userId])
    const r = await client.query(
      `INSERT INTO instruments (user_id, name, kind, string_count, tuning, fret_count, is_default, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.userId, p.name, p.kind, p.string_count, p.tuning, p.fret_count, p.is_default, p.notes],
    )
    return r.rows[0]
  })
  await logEvent(req.userId, 'instrument.created', { entityType: 'instrument', entityId: row.id, label: `Instrumento: ${row.name}` })
  res.status(201).json({ instrument: row })
}))

router.put('/instruments/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const p = instrumentPayload(req.body ?? {})
  const row = await tx(req.userId, async (client) => {
    if (p.is_default) {
      await client.query('UPDATE instruments SET is_default = false WHERE user_id = $1 AND id <> $2', [req.userId, id])
    }
    const r = await client.query(
      `UPDATE instruments SET name = $3, kind = $4, string_count = $5, tuning = $6,
         fret_count = $7, is_default = $8, notes = $9
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [id, req.userId, p.name, p.kind, p.string_count, p.tuning, p.fret_count, p.is_default, p.notes],
    )
    return r.rows[0]
  })
  if (!row) throw notFound('Instrumento não encontrado.')
  await logEvent(req.userId, 'instrument.updated', { entityType: 'instrument', entityId: id, label: `Instrumento: ${row.name}` })
  res.json({ instrument: row })
}))

router.delete('/instruments/:id', wrap(async (req, res) => {
  const id = uuid(req.params.id)
  const count = await q(req.userId, 'SELECT count(*)::int AS n FROM instruments WHERE user_id = $1', [req.userId])
  if (count.rows[0].n <= 1) throw new ApiError(409, 'Tens de manter pelo menos um instrumento.')
  const del = await q(req.userId, 'DELETE FROM instruments WHERE id = $1 AND user_id = $2 RETURNING id, is_default', [id, req.userId])
  if (!del.rowCount) throw notFound('Instrumento não encontrado.')
  if (del.rows[0].is_default) {
    await q(req.userId, `UPDATE instruments SET is_default = true
      WHERE id = (SELECT id FROM instruments WHERE user_id = $1 ORDER BY created_at LIMIT 1)`, [req.userId])
  }
  await logEvent(req.userId, 'instrument.deleted', { entityType: 'instrument', entityId: id, label: 'Instrumento removido' })
  res.json({ ok: true })
}))

// ---------------------------------------------------------------- definições
router.put('/settings', wrap(async (req, res) => {
  const b = req.body ?? {}
  const notation = b.notation && typeof b.notation === 'object' ? b.notation : {}
  const metronome = b.metronome && typeof b.metronome === 'object' ? b.metronome : {}
  const microphone = b.microphone && typeof b.microphone === 'object' ? b.microphone : {}
  const privacy = b.privacy && typeof b.privacy === 'object' ? b.privacy : {}
  const { rows } = await q(req.userId,
    `INSERT INTO settings (user_id, theme, accent, fret_count, left_handed, notation, metronome, microphone, privacy)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (user_id) DO UPDATE SET
       theme = EXCLUDED.theme, accent = EXCLUDED.accent, fret_count = EXCLUDED.fret_count,
       left_handed = EXCLUDED.left_handed, notation = EXCLUDED.notation,
       metronome = EXCLUDED.metronome, microphone = EXCLUDED.microphone,
       privacy = EXCLUDED.privacy, updated_at = now()
     RETURNING *`,
    [req.userId,
      enumValue(b.theme, ['midnight', 'graphite'], 'Tema', 'midnight'),
      enumValue(b.accent, ['amber', 'teal', 'violet'], 'Cor de destaque', 'amber'),
      int(b.fretCount, 'Casas', { min: 5, max: 24, fallback: 12 }),
      bool(b.leftHanded, false),
      JSON.stringify(notation), JSON.stringify(metronome), JSON.stringify(microphone), JSON.stringify(privacy)],
  )
  await logEvent(req.userId, 'settings.updated', { label: 'Definições actualizadas' })
  res.json({ settings: rows[0] })
}))

export default router

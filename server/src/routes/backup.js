import { Router } from 'express'
import { q, tx } from '../db.js'
import { wrap, enumValue, bad, ApiError } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'

const router = Router()

const BACKUP_VERSION = 1

/** Exporta tudo o que é do utilizador. Nunca inclui palavras-passe nem tokens. */
router.get('/export', wrap(async (req, res) => {
  const includeFiles = req.query.includeFiles === 'true'
  const uid = req.userId
  const [profile, instruments, settings, songs, sections, history, sessions, goals, skills, files, exercises, chordStates, feedback, activity, backups] = await Promise.all([
    q(uid, 'SELECT * FROM profiles WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM instruments WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM settings WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM songs WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM song_sections WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM song_status_history WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM practice_sessions WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM goals WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM skills WHERE user_id = $1', [uid]),
    q(uid, includeFiles
      ? `SELECT id, song_id, name, kind, mime_type, byte_size, fidelity, json_content, data, created_at FROM content_files WHERE user_id = $1`
      : `SELECT id, song_id, name, kind, mime_type, byte_size, fidelity, json_content, created_at FROM content_files WHERE user_id = $1`,
      [uid]),
    q(uid, 'SELECT * FROM exercises WHERE user_id = $1', [uid]),
    q(uid, 'SELECT * FROM chord_user_state WHERE user_id = $1', [uid]),
    q(uid, 'SELECT target_key, vote, reason, created_at FROM recommendation_feedback WHERE user_id = $1', [uid]),
    q(uid, 'SELECT event_type, entity_type, label, payload, created_at FROM activity_events WHERE user_id = $1 ORDER BY created_at', [uid]),
    q(uid, 'SELECT kind, mode, items, byte_size, created_at FROM backups WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [uid]),
  ])

  const payload = {
    format: 'fretflow-backup',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    includesFiles: includeFiles,
    counts: {
      songs: songs.rows.length,
      sections: sections.rows.length,
      sessions: sessions.rows.length,
      goals: goals.rows.length,
      skills: skills.rows.length,
      files: files.rows.length,
      exercises: exercises.rows.length,
    },
    data: {
      profile: profile.rows[0] ?? null,
      instruments: instruments.rows,
      settings: settings.rows[0] ?? null,
      songs: songs.rows,
      sections: sections.rows,
      history: history.rows,
      sessions: sessions.rows,
      goals: goals.rows,
      skills: skills.rows,
      files: files.rows.map((f) => ({ ...f, data: f.data ? f.data.toString('base64') : undefined })),
      exercises: exercises.rows,
      chordStates: chordStates.rows,
      feedback: feedback.rows,
      activity: activity.rows,
    },
    previousBackups: backups.rows,
  }

  const size = Buffer.byteLength(JSON.stringify(payload))
  await q(uid, `INSERT INTO backups (user_id, kind, items, byte_size) VALUES ($1,'export',$2,$3)`,
    [uid, JSON.stringify(payload.counts), size])
  await logEvent(uid, 'backup.exported', { label: `Cópia de segurança exportada (${(size / 1024).toFixed(0)} KB)`, payload: payload.counts })

  const filename = `fretflow-backup-${new Date().toISOString().slice(0, 10)}.json`
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send(JSON.stringify(payload, null, 2))
}))

/**
 * Importa uma cópia. dryRun=true devolve apenas a pré-visualização.
 * mode=merge junta registos sem duplicar; mode=replace substitui tudo (exige confirm=true).
 */
router.post('/import', wrap(async (req, res) => {
  const uid = req.userId
  const backup = req.body?.backup
  const mode = enumValue(req.body?.mode, ['merge', 'replace'], 'Modo', 'merge')
  const dryRun = req.body?.dryRun !== false
  const confirmed = req.body?.confirm === true

  if (!backup || backup.format !== 'fretflow-backup') throw bad('Ficheiro inválido: não é uma cópia do FretFlow.')
  if (!backup.data || typeof backup.data !== 'object') throw bad('A cópia não contém dados.')
  if (Number(backup.version) > BACKUP_VERSION) throw bad('Esta cópia foi criada por uma versão mais recente da aplicação.')
  if (mode === 'replace' && !dryRun && !confirmed) throw new ApiError(428, 'A substituição total exige confirmação explícita.')

  const data = backup.data
  const songsIn = Array.isArray(data.songs) ? data.songs : []
  const sessionsIn = Array.isArray(data.sessions) ? data.sessions : []
  const goalsIn = Array.isArray(data.goals) ? data.goals : []
  const skillsIn = Array.isArray(data.skills) ? data.skills : []
  const sectionsIn = Array.isArray(data.sections) ? data.sections : []
  const filesIn = Array.isArray(data.files) ? data.files : []

  const existing = await q(uid, `SELECT lower(btrim(title)) || '|' || lower(btrim(coalesce(artist,''))) AS key FROM songs WHERE user_id = $1`, [uid])
  const existingKeys = new Set(existing.rows.map((r) => r.key))
  const incomingNew = songsIn.filter((s) => !existingKeys.has(`${String(s.title || '').trim().toLowerCase()}|${String(s.artist || '').trim().toLowerCase()}`))

  const preview = {
    songs: { total: songsIn.length, new: incomingNew.length, duplicates: songsIn.length - incomingNew.length },
    sections: sectionsIn.length,
    sessions: sessionsIn.length,
    goals: goalsIn.length,
    skills: skillsIn.length,
    files: filesIn.length,
    profile: Boolean(data.profile),
    instruments: Array.isArray(data.instruments) ? data.instruments.length : 0,
  }

  if (dryRun) return res.json({ dryRun: true, mode, preview })

  const result = await tx(uid, async (client) => {
    if (mode === 'replace') {
      // A ordem respeita as chaves estrangeiras.
      await client.query('DELETE FROM content_files WHERE user_id = $1', [uid])
      await client.query('DELETE FROM song_sections WHERE user_id = $1', [uid])
      await client.query('DELETE FROM song_status_history WHERE user_id = $1', [uid])
      await client.query('DELETE FROM practice_sessions WHERE user_id = $1', [uid])
      await client.query('DELETE FROM goals WHERE user_id = $1', [uid])
      await client.query('DELETE FROM skills WHERE user_id = $1', [uid])
      await client.query('DELETE FROM exercises WHERE user_id = $1', [uid])
      await client.query('DELETE FROM songs WHERE user_id = $1', [uid])
      await client.query('DELETE FROM chord_user_state WHERE user_id = $1', [uid])
    }

    const idMap = new Map()
    let insertedSongs = 0
    let skippedSongs = 0

    for (const s of songsIn) {
      const title = String(s.title || '').trim()
      if (!title) continue
      const artist = s.artist ? String(s.artist).trim() : null
      const dup = await client.query(
        `SELECT id FROM songs WHERE user_id = $1 AND lower(btrim(title)) = lower(btrim($2))
           AND lower(btrim(coalesce(artist,''))) = lower(btrim(coalesce($3,'')))`, [uid, title, artist])
      if (dup.rowCount && mode === 'merge') {
        skippedSongs += 1
        idMap.set(s.id, dup.rows[0].id)
        continue
      }
      const inserted = await client.query(
        `INSERT INTO songs (user_id, title, artist, album, cover_url, genre, tuning, capo, song_key, bpm,
           difficulty, difficulty_source, status, is_favorite, chords, progression, rhythm, techniques, notes,
           source_url, practice_seconds, last_practiced_at, started_at, mastered_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,coalesce($25, now()))
         RETURNING id`,
        [uid, title, artist, s.album ?? null, s.cover_url ?? null, s.genre ?? null,
          Array.isArray(s.tuning) ? s.tuning : null, Number(s.capo) || 0, s.song_key ?? null, s.bpm ?? null,
          s.difficulty ?? null, s.difficulty_source ?? 'unknown',
          ['known', 'learning', 'want', 'paused'].includes(s.status) ? s.status : 'want',
          Boolean(s.is_favorite), Array.isArray(s.chords) ? s.chords : [],
          s.progression ?? null, s.rhythm ?? null, Array.isArray(s.techniques) ? s.techniques : [],
          s.notes ?? null, s.source_url ?? null, Number(s.practice_seconds) || 0,
          s.last_practiced_at ?? null, s.started_at ?? null, s.mastered_at ?? null, s.created_at ?? null])
      idMap.set(s.id, inserted.rows[0].id)
      insertedSongs += 1
    }

    let insertedSections = 0
    for (const sec of sectionsIn) {
      const songId = idMap.get(sec.song_id)
      if (!songId) continue
      await client.query(
        `INSERT INTO song_sections (user_id, song_id, name, kind, position, status, tabs, notes, tempo_bpm)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [uid, songId, String(sec.name || 'Secção').slice(0, 80), sec.kind ?? 'custom',
          Number(sec.position) || 0, sec.status ?? 'todo', sec.tabs ?? null, sec.notes ?? null, sec.tempo_bpm ?? null])
      insertedSections += 1
    }

    let insertedSessions = 0
    for (const ps of sessionsIn) {
      await client.query(
        `INSERT INTO practice_sessions (user_id, started_at, ended_at, duration_seconds, focus, exercises, techniques, rating, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [uid, ps.started_at ?? new Date().toISOString(), ps.ended_at ?? null, Number(ps.duration_seconds) || 0,
          ps.focus ?? null, Array.isArray(ps.exercises) ? ps.exercises : [],
          Array.isArray(ps.techniques) ? ps.techniques : [], ps.rating ?? null, ps.notes ?? null])
      insertedSessions += 1
    }

    let insertedGoals = 0
    for (const g of goalsIn) {
      if (!g.title) continue
      await client.query(
        `INSERT INTO goals (user_id, title, description, category, metric, target_value, current_value, unit, due_date, status, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [uid, String(g.title).slice(0, 160), g.description ?? null,
          ['song', 'solo', 'chord', 'scale', 'technique', 'rhythm', 'time', 'theory'].includes(g.category) ? g.category : 'technique',
          ['manual', 'sessions', 'minutes', 'songs'].includes(g.metric) ? g.metric : 'manual',
          g.target_value ?? null, Number(g.current_value) || 0, g.unit ?? null, g.due_date ?? null,
          ['active', 'completed', 'paused', 'archived'].includes(g.status) ? g.status : 'active', g.completed_at ?? null])
      insertedGoals += 1
    }

    let insertedSkills = 0
    for (const sk of skillsIn) {
      if (!sk.name) continue
      await client.query(
        `INSERT INTO skills (user_id, name, kind, status, level, notes)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (user_id, kind, lower(btrim(name))) DO UPDATE SET status = EXCLUDED.status, updated_at = now()`,
        [uid, String(sk.name).slice(0, 120), sk.kind ?? 'technique', sk.status ?? 'consulted', Number(sk.level) || 0, sk.notes ?? null])
      insertedSkills += 1
    }

    let insertedFiles = 0
    for (const f of filesIn) {
      if (!f.name) continue
      await client.query(
        `INSERT INTO content_files (user_id, song_id, name, kind, mime_type, byte_size, data, json_content, fidelity)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [uid, idMap.get(f.song_id) ?? null, String(f.name).slice(0, 200),
          ['musicxml', 'midi', 'pdf', 'tab_json', 'image', 'text'].includes(f.kind) ? f.kind : 'text',
          f.mime_type ?? null, Number(f.byte_size) || 0,
          f.data ? Buffer.from(f.data, 'base64') : null,
          f.json_content ? JSON.stringify(f.json_content) : null, f.fidelity ?? 'imported'])
      insertedFiles += 1
    }

    let insertedChordStates = 0
    for (const cs of Array.isArray(data.chordStates) ? data.chordStates : []) {
      await client.query(
        `INSERT INTO chord_user_state (user_id, chord_id, is_favorite, status)
         SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM chords WHERE id = $2)
         ON CONFLICT (user_id, chord_id) DO UPDATE SET is_favorite = EXCLUDED.is_favorite, status = EXCLUDED.status`,
        [uid, String(cs.chord_id).slice(0, 20), Boolean(cs.is_favorite), cs.status ?? 'none'])
      insertedChordStates += 1
    }

    // perfil, instrumentos e definições
    if (data.profile) {
      const p = data.profile
      await client.query(
        `INSERT INTO profiles (user_id, display_name, level, experience_months, favorite_genres, favorite_artists,
           main_goal, known_chords, known_techniques, struggles, daily_goal_minutes, onboarded)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (user_id) DO UPDATE SET
           level = EXCLUDED.level, experience_months = EXCLUDED.experience_months,
           favorite_genres = EXCLUDED.favorite_genres, favorite_artists = EXCLUDED.favorite_artists,
           main_goal = EXCLUDED.main_goal, known_chords = EXCLUDED.known_chords,
           known_techniques = EXCLUDED.known_techniques, struggles = EXCLUDED.struggles,
           daily_goal_minutes = EXCLUDED.daily_goal_minutes, onboarded = EXCLUDED.onboarded, updated_at = now()`,
        [uid, p.display_name ?? null, p.level ?? 'beginner', p.experience_months ?? null,
          Array.isArray(p.favorite_genres) ? p.favorite_genres : [], Array.isArray(p.favorite_artists) ? p.favorite_artists : [],
          p.main_goal ?? null, Array.isArray(p.known_chords) ? p.known_chords : [],
          Array.isArray(p.known_techniques) ? p.known_techniques : [], Array.isArray(p.struggles) ? p.struggles : [],
          Number(p.daily_goal_minutes) || 20, Boolean(p.onboarded)])
    }
    if (mode === 'replace' && Array.isArray(data.instruments) && data.instruments.length) {
      await client.query('DELETE FROM instruments WHERE user_id = $1', [uid])
      for (const ins of data.instruments) {
        await client.query(
          `INSERT INTO instruments (user_id, name, kind, string_count, tuning, fret_count, is_default, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [uid, String(ins.name || 'Guitarra').slice(0, 80), ins.kind ?? 'acoustic',
            Number(ins.string_count) || 6, Array.isArray(ins.tuning) ? ins.tuning : ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
            Number(ins.fret_count) || 12, Boolean(ins.is_default), ins.notes ?? null])
      }
    }

    const counts = {
      songs: insertedSongs, skippedSongs, sections: insertedSections, sessions: insertedSessions,
      goals: insertedGoals, skills: insertedSkills, files: insertedFiles, chordStates: insertedChordStates,
    }
    await client.query(`INSERT INTO backups (user_id, kind, mode, items, byte_size) VALUES ($1,'import',$2,$3,$4)`,
      [uid, mode, JSON.stringify(counts), Buffer.byteLength(JSON.stringify(data))])
    return counts
  })

  await logEvent(uid, 'backup.imported', { label: `Cópia importada (${mode})`, payload: result })
  res.json({ dryRun: false, mode, imported: result })
}))

router.get('/history', wrap(async (req, res) => {
  const { rows } = await q(req.userId,
    'SELECT kind, mode, items, byte_size, created_at FROM backups WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [req.userId])
  res.json({ backups: rows })
}))

export default router

import { Router } from 'express'
import { q } from '../db.js'
import { wrap, int } from '../lib/http.js'

const router = Router()

/** Visão global calculada exclusivamente a partir de registos reais. */
router.get('/overview', wrap(async (req, res) => {
  const [statusCounts, totals, daily, weekly, sessionsAgg, streak, goals, skills, topSongs, sections] = await Promise.all([
    q(req.userId, `SELECT status, count(*)::int AS n FROM songs WHERE user_id = $1 GROUP BY status`, [req.userId]),
    q(req.userId, `SELECT
        COALESCE(sum(duration_seconds),0)::int AS total_seconds,
        count(*)::int AS total_sessions,
        COALESCE(sum(duration_seconds) FILTER (WHERE started_at >= now() - interval '7 days'),0)::int AS week_seconds,
        COALESCE(sum(duration_seconds) FILTER (WHERE started_at >= now() - interval '30 days'),0)::int AS month_seconds,
        COALESCE(avg(duration_seconds),0)::int AS avg_seconds
      FROM practice_sessions WHERE user_id = $1`, [req.userId]),
    q(req.userId, `SELECT to_char(d.day,'YYYY-MM-DD') AS day,
        COALESCE(sum(ps.duration_seconds),0)::int AS seconds,
        count(ps.id)::int AS sessions
      FROM generate_series(
        (now() AT TIME ZONE 'utc')::date - interval '29 days',
        (now() AT TIME ZONE 'utc')::date, interval '1 day') AS d(day)
      LEFT JOIN practice_sessions ps
        ON (ps.started_at AT TIME ZONE 'utc')::date = d.day AND ps.user_id = $1
      GROUP BY d.day ORDER BY d.day`, [req.userId]),
    q(req.userId, `SELECT to_char(date_trunc('week', ps.started_at),'YYYY-MM-DD') AS week,
        COALESCE(sum(ps.duration_seconds),0)::int AS seconds, count(*)::int AS sessions
      FROM practice_sessions ps
      WHERE ps.user_id = $1 AND ps.started_at >= now() - interval '12 weeks'
      GROUP BY 1 ORDER BY 1`, [req.userId]),
    q(req.userId, `SELECT count(*)::int AS n, COALESCE(max(duration_seconds),0)::int AS longest
      FROM practice_sessions WHERE user_id = $1 AND started_at >= now() - interval '30 days'`, [req.userId]),
    q(req.userId, `WITH days AS (
        SELECT DISTINCT (started_at AT TIME ZONE 'utc')::date AS day
        FROM practice_sessions WHERE user_id = $1
      ), ranked AS (
        SELECT day, row_number() OVER (ORDER BY day DESC) AS rn FROM days
      )
      SELECT count(*)::int AS streak FROM ranked
      WHERE day = (current_date - (rn - 1)::int)`, [req.userId]),
    q(req.userId, `SELECT status, count(*)::int AS n FROM goals WHERE user_id = $1 GROUP BY status`, [req.userId]),
    q(req.userId, `SELECT kind, status, count(*)::int AS n FROM skills WHERE user_id = $1 GROUP BY kind, status`, [req.userId]),
    q(req.userId, `SELECT id, title, artist, practice_seconds, status, last_practiced_at
      FROM songs WHERE user_id = $1 AND practice_seconds > 0 ORDER BY practice_seconds DESC LIMIT 5`, [req.userId]),
    q(req.userId, `SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status = 'mastered')::int AS mastered,
        count(*) FILTER (WHERE status IN ('learning','practiced'))::int AS in_progress
      FROM song_sections WHERE user_id = $1`, [req.userId]),
  ])

  const byStatus = { known: 0, learning: 0, want: 0, paused: 0 }
  statusCounts.rows.forEach((r) => { byStatus[r.status] = r.n })

  res.json({
    songs: {
      byStatus,
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
      favorites: null,
    },
    practice: {
      ...totals.rows[0],
      sessions30d: sessionsAgg.rows[0].n,
      longest30d: sessionsAgg.rows[0].longest,
      streakDays: streak.rows[0]?.streak ?? 0,
    },
    daily: daily.rows,
    weekly: weekly.rows,
    goals: Object.fromEntries(goals.rows.map((r) => [r.status, r.n])),
    skills: skills.rows,
    sections: sections.rows[0],
    topSongs: topSongs.rows,
    generatedAt: new Date().toISOString(),
  })
}))

router.get('/activity', wrap(async (req, res) => {
  const limit = int(req.query.limit, 'Limite', { min: 1, max: 100, fallback: 20 })
  const { rows } = await q(req.userId,
    `SELECT * FROM activity_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${limit}`, [req.userId])
  res.json({ activity: rows })
}))

export default router

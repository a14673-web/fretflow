import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { adminPool } from './db.js'
import { ApiError } from './lib/http.js'

export const SESSION_COOKIE = 'ff_session'
const SESSION_DAYS = 30
const BCRYPT_ROUNDS = 12

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex')
}

export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash)
}

/**
 * Cria a conta do proprietário. Só é possível quando não existe nenhuma conta:
 * não há registo público.
 */
export async function createOwner({ email, password, displayName }) {
  const existing = await adminPool.query('SELECT count(*)::int AS n FROM users')
  if (existing.rows[0].n > 0) {
    throw new ApiError(409, 'A conta do proprietário já existe. Inicia sessão em vez de criar outra.')
  }
  const passwordHash = await hashPassword(password)
  const client = await adminPool.connect()
  try {
    await client.query('BEGIN')
    const user = await client.query(
      `INSERT INTO users (email, password_hash, display_name)
       VALUES ($1, $2, $3) RETURNING id, email, display_name, created_at`,
      [email.toLowerCase(), passwordHash, displayName || null],
    )
    const id = user.rows[0].id
    await client.query(`INSERT INTO profiles (user_id, display_name) VALUES ($1, $2)`, [id, displayName || null])
    await client.query(`INSERT INTO settings (user_id) VALUES ($1)`, [id])
    await client.query(
      `INSERT INTO instruments (user_id, name, kind, string_count, tuning, fret_count, is_default)
       VALUES ($1, 'Guitarra acústica', 'acoustic', 6, ARRAY['E2','A2','D3','G3','B3','E4'], 12, true)`,
      [id],
    )
    await client.query('COMMIT')
    return user.rows[0]
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function createSession(userId, req, res) {
  const token = randomToken()
  const csrf = randomToken(16)
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5)
  await adminPool.query(
    `INSERT INTO auth_sessions (user_id, token_hash, csrf_token, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, hashToken(token), csrf, (req.headers['user-agent'] || '').slice(0, 300), req.ip || null, expires],
  )
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    expires,
    path: '/',
  })
  return { csrf, expires }
}

function isSecureRequest(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https'
}

export async function destroySession(req, res) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (token) {
    await adminPool.query('DELETE FROM auth_sessions WHERE token_hash = $1', [hashToken(token)])
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' })
}

export async function currentSession(req) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (!token) return null
  const { rows } = await adminPool.query(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at, u.id AS user_id, u.email, u.display_name
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  )
  if (!rows.length) return null
  // renova "last_seen" no máximo a cada 5 minutos
  adminPool
    .query(`UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '5 minutes'`, [rows[0].session_id])
    .catch(() => {})
  return rows[0]
}

export async function requireAuth(req, res, next) {
  try {
    const session = await currentSession(req)
    if (!session) return res.status(401).json({ error: 'Sessão inválida ou expirada. Inicia sessão novamente.' })
    req.session = session
    req.userId = session.user_id
    next()
  } catch (err) {
    next(err)
  }
}

/** Protecção CSRF por duplo envio: o token da sessão tem de vir no cabeçalho. */
export function requireCsrf(req, res, next) {
  const sent = req.headers['x-csrf-token']
  if (!sent || sent !== req.session?.csrf_token) {
    return res.status(403).json({ error: 'Token CSRF inválido. Recarrega a página.' })
  }
  next()
}

export async function loginRateLimited(email, ip) {
  const { rows } = await adminPool.query(
    `SELECT count(*)::int AS n FROM login_attempts
      WHERE ok = false AND created_at > now() - interval '15 minutes'
        AND (email = $1 OR ip = $2)`,
    [email, ip],
  )
  return rows[0].n >= 8
}

export async function recordLoginAttempt(email, ip, ok) {
  await adminPool.query('INSERT INTO login_attempts (email, ip, ok) VALUES ($1, $2, $3)', [email, ip, ok])
}

export async function pruneExpired() {
  await adminPool.query('DELETE FROM auth_sessions WHERE expires_at < now()')
  await adminPool.query("DELETE FROM login_attempts WHERE created_at < now() - interval '7 days'")
}

import { Router } from 'express'
import { adminPool } from '../db.js'
import {
  createOwner, createSession, destroySession, currentSession, requireAuth, requireCsrf,
  hashPassword, verifyPassword, loginRateLimited, recordLoginAttempt, pruneExpired,
} from '../auth.js'
import { wrap, str, bad, ApiError } from '../lib/http.js'
import { logEvent } from '../lib/activity.js'

const router = Router()

function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 10) return 'A palavra-passe tem de ter pelo menos 10 caracteres.'
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return 'A palavra-passe tem de incluir letras e números.'
  if (password.length > 200) return 'A palavra-passe é demasiado longa.'
  return null
}

/** Estado público mínimo: só diz se existe conta e se há sessão válida. */
router.get('/status', wrap(async (req, res) => {
  const owner = await adminPool.query('SELECT id FROM users LIMIT 1')
  const session = owner.rows.length ? await currentSession(req) : null
  res.json({
    needsSetup: owner.rows.length === 0,
    authenticated: Boolean(session),
    user: session ? { email: session.email, displayName: session.display_name } : null,
  })
}))

router.post('/setup', wrap(async (req, res) => {
  const email = str(req.body.email, 'Email', { required: true, max: 200 })
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Email inválido.')
  const problem = passwordProblem(req.body.password)
  if (problem) throw bad(problem)
  const displayName = str(req.body.displayName, 'Nome', { max: 80 })

  const user = await createOwner({ email, password: req.body.password, displayName })
  const { csrf } = await createSession(user.id, req, res)
  await logEvent(user.id, 'account.created', { label: 'Conta criada' })
  res.status(201).json({ user: { email: user.email, displayName: user.display_name }, csrf })
}))

router.post('/login', wrap(async (req, res) => {
  const email = str(req.body.email, 'Email', { required: true, max: 200 }).toLowerCase()
  const password = typeof req.body.password === 'string' ? req.body.password : ''
  if (await loginRateLimited(email, req.ip)) {
    throw new ApiError(429, 'Demasiadas tentativas falhadas. Tenta novamente em 15 minutos.')
  }
  const { rows } = await adminPool.query(
    'SELECT id, email, display_name, password_hash FROM users WHERE email = $1', [email],
  )
  const user = rows[0]
  const ok = user ? await verifyPassword(password, user.password_hash) : false
  await recordLoginAttempt(email, req.ip, ok)
  if (!ok) throw new ApiError(401, 'Email ou palavra-passe incorrectos.')

  await pruneExpired()
  const { csrf } = await createSession(user.id, req, res)
  await logEvent(user.id, 'auth.login', { label: 'Sessão iniciada' })
  res.json({ user: { email: user.email, displayName: user.display_name }, csrf })
}))

router.post('/logout', requireAuth, wrap(async (req, res) => {
  await destroySession(req, res)
  res.json({ ok: true })
}))

/** Devolve o token CSRF para a sessão actual (usado após recarregar a página). */
router.get('/session', requireAuth, wrap(async (req, res) => {
  res.json({
    user: { email: req.session.email, displayName: req.session.display_name },
    csrf: req.session.csrf_token,
  })
}))

router.post('/password', requireAuth, requireCsrf, wrap(async (req, res) => {
  const current = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : ''
  const problem = passwordProblem(req.body.newPassword)
  if (problem) throw bad(problem)
  const { rows } = await adminPool.query('SELECT password_hash FROM users WHERE id = $1', [req.userId])
  if (!rows.length || !(await verifyPassword(current, rows[0].password_hash))) {
    throw new ApiError(401, 'Palavra-passe actual incorrecta.')
  }
  const hash = await hashPassword(req.body.newPassword)
  await adminPool.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [hash, req.userId])
  // encerra as outras sessões
  await adminPool.query('DELETE FROM auth_sessions WHERE user_id = $1 AND id <> $2', [req.userId, req.session.session_id])
  await logEvent(req.userId, 'auth.password_changed', { label: 'Palavra-passe alterada' })
  res.json({ ok: true })
}))

export default router

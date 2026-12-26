import pg from 'pg'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PG, EXTERNAL_DB } from './pgManager.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations')

function externalSsl(url) {
  if (process.env.FF_PG_SSL === 'false') return undefined
  if (process.env.FF_PG_SSL === 'true') return { rejectUnauthorized: process.env.FF_PG_VERIFY === 'true' }
  const m = /[?&]sslmode=([a-z]+)/i.exec(url || '')
  const mode = m?.[1]?.toLowerCase()
  if (mode && mode !== 'disable') return { rejectUnauthorized: process.env.FF_PG_VERIFY === 'true' }
  if (mode === 'disable') return undefined
  // Serviços geridos (Neon, Supabase, Render) exigem TLS por omissão.
  const host = (() => { try { return new URL(url).hostname } catch { return '' } })()
  const local = !host || host === 'localhost' || host === '127.0.0.1'
  return local ? undefined : { rejectUnauthorized: process.env.FF_PG_VERIFY === 'true' }
}

const baseConfig = EXTERNAL_DB
  ? { connectionString: process.env.DATABASE_URL, ssl: externalSsl(process.env.DATABASE_URL) }
  : { host: PG.host, port: PG.port, database: PG.database }

// Pool administrativo: dono do schema (migrações, grants e autenticação).
export const adminPool = new pg.Pool({
  ...baseConfig,
  user: EXTERNAL_DB ? undefined : PG.superUser,
  password: EXTERNAL_DB ? undefined : PG.superPassword,
  max: 5,
})

// Pool da aplicação: role sem bypass de RLS. Todas as queries de dados pessoais passam aqui.
export const appPool = new pg.Pool({
  ...baseConfig,
  user: EXTERNAL_DB ? undefined : PG.appUser,
  password: EXTERNAL_DB ? undefined : PG.appPassword,
  max: 10,
})

/**
 * Executa uma query em nome de um utilizador. A definição de app.user_id dentro da
 * transacção é o que activa as políticas de Row Level Security.
 */
export async function q(userId, text, params = []) {
  const client = await appPool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId])
    const res = await client.query(text, params)
    await client.query('COMMIT')
    return res
  } catch (err) {
    try { await client.query('ROLLBACK') } catch { /* ignore */ }
    throw err
  } finally {
    client.release()
  }
}

/** Várias queries na mesma transacção e com o mesmo utilizador. */
export async function tx(userId, fn) {
  const client = await appPool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId])
    const out = await fn(client)
    await client.query('COMMIT')
    return out
  } catch (err) {
    try { await client.query('ROLLBACK') } catch { /* ignore */ }
    throw err
  } finally {
    client.release()
  }
}

async function grantAppRole() {
  if (EXTERNAL_DB) return // o utilizador da base de dados externa já é dono do schema
  await adminPool.query(`
    GRANT USAGE ON SCHEMA public TO ${PG.appUser};
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${PG.appUser};
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${PG.appUser};
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${PG.appUser};
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO ${PG.appUser};
  `)
}

export async function migrate(log = console.log) {
  await adminPool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`)
  const applied = new Set((await adminPool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort()

  for (const file of files) {
    if (applied.has(file)) continue
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8')
    const client = await adminPool.connect()
    try {
      await client.query('BEGIN')
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
      await client.query('COMMIT')
      log(`[db] migração aplicada: ${file}`)
    } catch (err) {
      await client.query('ROLLBACK')
      throw new Error(`Migração ${file} falhou: ${err.message}`)
    } finally {
      client.release()
    }
  }
  await grantAppRole()
}

export async function health() {
  const t0 = Date.now()
  const r = await adminPool.query('SELECT current_database() AS db, version() AS v, now() AS now')
  const counts = await adminPool.query(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM songs) AS songs,
      (SELECT count(*)::int FROM practice_sessions) AS sessions
  `)
  return {
    ok: true,
    latencyMs: Date.now() - t0,
    database: r.rows[0].db,
    version: r.rows[0].v.split(' ').slice(0, 2).join(' '),
    serverTime: r.rows[0].now,
    ...counts.rows[0],
  }
}

import net from 'node:net'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(__dirname, '../..')

export const EXTERNAL_DB = Boolean(process.env.DATABASE_URL)

export const PG = {
  host: '127.0.0.1',
  port: Number(process.env.FF_PG_PORT || 5433),
  database: process.env.FF_PG_DB || 'fretflow',
  superUser: 'fretflow',
  superPassword: 'fretflow_local',
  appUser: 'fretflow_app',
  appPassword: 'fretflow_app_local',
  dataDir: process.env.FF_PG_DIR || path.join(ROOT, '.pgdata'),
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port }, () => {
      socket.end()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
    socket.setTimeout(800, () => {
      socket.destroy()
      resolve(false)
    })
  })
}

/**
 * Garante que o PostgreSQL local está a correr. O processo do servidor é o dono
 * do ciclo de vida da base de dados, para que o preview funcione com um só comando.
 */
export async function ensurePostgres(log = console.log) {
  if (EXTERNAL_DB) {
    log('[pg] DATABASE_URL definido: a usar PostgreSQL externo (sem cluster local)')
    return { external: true }
  }
  if (await isPortOpen(PG.port)) {
    log(`[pg] PostgreSQL já activo em 127.0.0.1:${PG.port}`)
    return { external: true }
  }

  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  const firstRun = !fs.existsSync(path.join(PG.dataDir, 'PG_VERSION'))
  const pg = new EmbeddedPostgres({
    databaseDir: PG.dataDir,
    user: PG.superUser,
    password: PG.superPassword,
    port: PG.port,
    persistent: true,
    onLog: () => {},
  })

  if (firstRun) {
    log('[pg] primeira execução: a inicializar o cluster de dados')
    await pg.initialise()
  }
  await pg.start()
  log(`[pg] PostgreSQL iniciado (${firstRun ? 'novo cluster' : 'dados existentes'}) → ${PG.dataDir}`)

  // cria a base de dados se ainda não existir
  const { Client } = await import('pg')
  const boot = new Client({
    host: PG.host, port: PG.port, user: PG.superUser, password: PG.superPassword, database: 'postgres',
  })
  await boot.connect()
  const exists = await boot.query('SELECT 1 FROM pg_database WHERE datname = $1', [PG.database])
  if (exists.rowCount === 0) {
    await boot.query(`CREATE DATABASE ${PG.database}`)
    log(`[pg] base de dados "${PG.database}" criada`)
  }
  await boot.end()

  // role da aplicação (sujeita a RLS)
  const app = new Client({
    host: PG.host, port: PG.port, user: PG.superUser, password: PG.superPassword, database: PG.database,
  })
  await app.connect()
  const role = await app.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [PG.appUser])
  if (role.rowCount === 0) {
    await app.query(`CREATE ROLE ${PG.appUser} LOGIN PASSWORD '${PG.appPassword}' NOSUPERUSER NOBYPASSRLS`)
    log(`[pg] role de aplicação "${PG.appUser}" criada (RLS activo)`)
  }
  await app.end()

  globalThis.__ffPg = pg
  return { external: false, instance: pg }
}

export async function stopPostgres() {
  const pg = globalThis.__ffPg
  if (pg) {
    await pg.stop()
    globalThis.__ffPg = null
  }
}

import express from 'express'
import cookieParser from 'cookie-parser'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ensurePostgres, ROOT, stopPostgres } from './pgManager.js'
import { migrate, health, adminPool, appPool } from './db.js'
import { seedChords } from './seed.js'
import { requireAuth, requireCsrf } from './auth.js'
import { ApiError } from './lib/http.js'

import authRoutes from './routes/auth.js'
import profileRoutes from './routes/profile.js'
import songRoutes from './routes/songs.js'
import practiceRoutes from './routes/practice.js'
import progressRoutes from './routes/progress.js'
import chordRoutes from './routes/chords.js'
import recommendationRoutes from './routes/recommendations.js'
import teacherRoutes from './routes/teacher.js'
import libraryRoutes from './routes/library.js'
import filesRoutes from './routes/files.js'
import backupRoutes from './routes/backup.js'
import discoverRoutes from './routes/discover.js'
import catalogRoutes from './routes/catalog.js'
import sourceRoutes from './routes/sources.js'
import searchRoutes from './routes/search.js'
import discoveryRoutes from './routes/discovery.js'
import analysisRoutes from './routes/analysis.js'
import musicRoutes, { ensureLibrary } from './routes/music.js'
import feedRoutes from './routes/feed.js'
import interestRoutes from './routes/interests.js'
import { linkLegacyArtists } from './lib/artistLinks.js'
import { recoverStale } from './services/audio/queue.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)
const CLIENT_DIST = path.join(ROOT, 'client', 'dist')

const app = express()
app.set('trust proxy', 1)
app.disable('x-powered-by')

app.use(express.json({ limit: '12mb' }))
app.use(cookieParser())

// Cabeçalhos de segurança. A app é privada: nunca deve ser indexada.
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()')
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob:",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'self'",
      "frame-ancestors 'self' https:",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  )
  next()
})

app.get('/api/health', async (req, res) => {
  try {
    res.json({ status: 'ok', ...(await health()) })
  } catch (err) {
    res.status(503).json({ status: 'degraded', error: err.message })
  }
})

app.use('/api/auth', authRoutes)

// A partir daqui tudo exige sessão válida.
app.use('/api', requireAuth)
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  return requireCsrf(req, res, next)
})

app.use('/api/profile', profileRoutes)
app.use('/api/songs', songRoutes)
app.use('/api/practice', practiceRoutes)
app.use('/api/progress', progressRoutes)
app.use('/api/chords', chordRoutes)
app.use('/api/recommendations', recommendationRoutes)
app.use('/api/teacher', teacherRoutes)
app.use('/api/library', libraryRoutes)
app.use('/api/files', filesRoutes)
app.use('/api/backup', backupRoutes)
app.use('/api/discover', discoverRoutes)
app.use('/api/catalog', catalogRoutes)
app.use('/api/sources', sourceRoutes)
app.use('/api/search', searchRoutes)
app.use('/api/discovery', discoveryRoutes)
app.use('/api/analysis', analysisRoutes)
app.use('/api/music', musicRoutes)
app.use('/api/feed', feedRoutes)
app.use('/api/me', interestRoutes)

app.use('/api', (req, res) => res.status(404).json({ error: `Rota de API inexistente: ${req.method} ${req.originalUrl}` }))

// ------------------------------------------------------------ cliente (SPA)
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache')
      } else if (/\.(js|css|png|svg|woff2)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
    },
  }))
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    if (req.path.startsWith('/api/')) return next()
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(CLIENT_DIST, 'index.html'))
  })
} else {
  app.use((req, res) => {
    res.status(200).send('<h1>FretFlow</h1><p>Cliente ainda não compilado. Executa <code>npm run build</code>.</p>')
  })
}

// --------------------------------------------------------------- erros
app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, details: err.details })
  }
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 600) {
    return res.status(err.status).json({ error: err.message })
  }
  if (err?.code === '23505') return res.status(409).json({ error: 'Já existe um registo com estes dados.' })
  if (err?.code === '23503') return res.status(409).json({ error: 'Referência inválida: o registo relacionado não existe.' })
  if (err?.code === '23514') return res.status(400).json({ error: 'Valor recusado pelas regras de integridade da base de dados.' })
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Pedido demasiado grande.' })
  console.error('[erro]', err)
  res.status(500).json({ error: 'Erro interno. A operação não foi concluída.' })
})

async function main() {
  console.log('▶ FretFlow — a iniciar servidor')
  await ensurePostgres()
  await migrate()
  await seedChords()
  try {
    const linked = await linkLegacyArtists()
    if (linked) console.log(`[artistas] ${linked} artista(s) em texto livre ligados ao catálogo`)
  } catch (err) {
    console.error('[artistas] não foi possível ligar artistas existentes:', err.message)
  }
  try {
    const library = await ensureLibrary()
    console.log('[music]', library.skipped
      ? `biblioteca de acordes já completa (${library.chords} acordes)`
      : `biblioteca reconstruída: ${library.chords} acordes, ${library.valid_voicings} posições válidas`)
  } catch (err) {
    console.error('[music] falha ao preparar a biblioteca de acordes:', err.message)
  }
  try {
    const stale = await recoverStale()
    if (stale) console.log(`[análise] ${stale} tarefa(s) interrompida(s) por reinício marcadas como falhadas`)
  } catch (err) {
    console.error('[análise] não foi possível limpar tarefas pendentes:', err.message)
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`▶ FretFlow disponível em http://0.0.0.0:${PORT}`)
  })
}

const shutdown = async (signal) => {
  console.log(`\n▶ ${signal}: a encerrar…`)
  try { await adminPool.end() } catch { /* já fechado */ }
  try { await appPool.end() } catch { /* já fechado */ }
  try { await stopPostgres() } catch (err) { console.error(err.message) }
  process.exit(0)
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

main().catch((err) => {
  console.error('Falha ao iniciar:', err)
  process.exit(1)
})

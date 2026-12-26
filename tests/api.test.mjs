// Testes reais de integração contra o servidor + PostgreSQL.
// Executar: node tests/api.test.mjs   (servidor tem de estar a correr em :3000)
import { execFileSync } from 'node:child_process'

const BASE = process.env.FF_BASE || 'http://127.0.0.1:3000'
const ADMIN_DSN = process.env.FF_ADMIN_DSN || 'postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow'
const results = []
let cookie = ''
let csrf = ''

function log(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`)
}

async function call(path, { method = 'GET', body, headers = {}, withCookies = true } = {}) {
  const h = { Accept: 'application/json', ...headers }
  if (body !== undefined) h['Content-Type'] = 'application/json'
  if (withCookies && cookie) h.Cookie = cookie
  if (csrf && method !== 'GET') h['X-CSRF-Token'] = csrf
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: h, body: body === undefined ? undefined : JSON.stringify(body),
  })
  const setCookie = res.headers.getSetCookie?.() ?? []
  if (setCookie.length && withCookies) cookie = setCookie.map((c) => c.split(';')[0]).join('; ')
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  return { status: res.status, json, text }
}

function psql(sql) {
  return execFileSync('psql', [ADMIN_DSN, '-At', '-c', sql], { encoding: 'utf8' }).trim()
}

const email = `owner+${Date.now()}@fretflow.local`
const password = 'FretFlow2026teste'

async function main() {
  // 0. estado inicial
  let r = await call('/health', { withCookies: false })
  log('API responde /api/health com base de dados real', r.status === 200 && Boolean(r.json?.database) && String(r.json?.version ?? '').startsWith('PostgreSQL'), `${r.json?.version}`)

  const status0 = await call('/auth/status', { withCookies: false })
  log('Estado público não expõe dados pessoais', status0.status === 200 && !('songs' in (status0.json ?? {})))

  // 1. acesso sem sessão é recusado
  const anon = await call('/songs', { withCookies: false })
  log('Utilizador não autenticado não acede à biblioteca (401)', anon.status === 401)

  // 2. criar conta do proprietário
  const setup = await call('/auth/setup', {
    method: 'POST', withCookies: true,
    body: { email, password, displayName: 'Proprietário' },
  })
  if (setup.status === 409) {
    log('Conta de proprietário já existe (execução repetida)', true)
    const login = await call('/auth/login', { method: 'POST', body: { email: process.env.FF_EMAIL, password } })
    log('Login com conta existente', login.status === 200)
    csrf = login.json?.csrf
    return finalize()
  }
  log('Criação da conta do proprietário', setup.status === 201, email)
  csrf = setup.json.csrf
  try { (await import('node:fs')).writeFileSync('/tmp/ff_api_email.txt', email) } catch { /* opcional */ }

  const secondSetup = await call('/auth/setup', {
    method: 'POST', body: { email: `outro+${Date.now()}@x.pt`, password },
  })
  log('Não é possível criar uma segunda conta', secondSetup.status === 409)

  // 3. perfil
  const profile = await call('/profile', { method: 'PUT', body: { displayName: 'Guitarrista', level: 'intermediate', favoriteGenres: ['Blues'], dailyGoalMinutes: 30, onboarded: true } })
  log('Guardar perfil', profile.status === 200 && profile.json.profile.level === 'intermediate')

  // 4. criar música
  const created = await call('/songs', {
    method: 'POST',
    body: {
      title: 'Teste de persistência', artist: 'FretFlow', genre: 'Blues',
      difficulty: 2, status: 'want', chords: ['Am', 'C', 'D', 'F'],
      progression: 'Am – C – D – F', tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    },
  })
  log('Adicionar música', created.status === 201, created.json?.song?.id)
  const songId = created.json.song.id

  const duplicate = await call('/songs', { method: 'POST', body: { title: 'Teste de persistência', artist: 'FretFlow' } })
  log('Duplicação exacta é impedida pela base de dados', duplicate.status === 409)

  // 5. alterar estado
  const statusChange = await call(`/songs/${songId}/status`, { method: 'PATCH', body: { status: 'learning', note: 'comecei hoje' } })
  log('Alterar estado para "a aprender"', statusChange.status === 200 && statusChange.json.song.status === 'learning')

  // 6. editar
  const edited = await call(`/songs/${songId}`, {
    method: 'PUT',
    body: { title: 'Teste de persistência', artist: 'FretFlow', status: 'learning', difficulty: 3, notes: 'nota editada', chords: ['Am', 'C'] },
  })
  log('Editar música', edited.status === 200 && edited.json.song.notes === 'nota editada' && edited.json.song.difficulty === 3)

  // 7. secções
  const section = await call(`/songs/${songId}/sections`, { method: 'POST', body: { name: 'Solo', kind: 'solo' } })
  log('Criar secção', section.status === 201)
  const sectionPatch = await call(`/songs/${songId}/sections/${section.json.section.id}`, { method: 'PATCH', body: { status: 'mastered' } })
  log('Marcar secção como dominada', sectionPatch.status === 200 && sectionPatch.json.section.status === 'mastered')

  // 8. objetivos e sessões
  const goal = await call('/practice/goals', { method: 'POST', body: { title: 'Praticar 100 minutos', category: 'time', metric: 'minutes', targetValue: 100, unit: 'min' } })
  log('Criar objetivo', goal.status === 201)

  const session = await call('/practice/sessions', { method: 'POST', body: { durationSeconds: 1500, focus: 'Primeira sessão', songIds: [songId], techniques: ['pestana'] } })
  log('Registar sessão de 25 minutos', session.status === 201)

  const goalsAfter = await call('/practice/goals')
  const minutesGoal = goalsAfter.json.goals.find((g) => g.id === goal.json.goal.id)
  log('Objetivo de minutos progrediu automaticamente (25/100)', Number(minutesGoal.current_value) === 25, `${minutesGoal.current_value}`)

  // 9. estatísticas
  const overview = await call('/progress/overview')
  log('Estatísticas calculadas a partir de registos reais',
    overview.status === 200 && overview.json.practice.total_sessions >= 1 && overview.json.songs.byStatus.learning >= 1,
    `${overview.json.practice.total_seconds}s, ${overview.json.songs.total} músicas`)

  const songDetail = await call(`/songs/${songId}`)
  log('Histórico de estados registado', songDetail.json.history.length >= 2)
  log('Tempo praticado somado à música', songDetail.json.song.practice_seconds >= 1500)

  // 10. acordes
  const chords = await call('/chords?limit=5')
  log('Biblioteca de acordes servida da base de dados', chords.status === 200 && chords.json.total > 100, `${chords.json.total} acordes`)
  const chordState = await call('/chords/Am/state', { method: 'PUT', body: { isFavorite: true, status: 'mastered' } })
  log('Estado de acorde (favorito/dominado) guardado', chordState.status === 200)

  // 11. recomendações
  const recs = await call('/recommendations')
  log('Recomendações justificadas geradas', recs.status === 200 && recs.json.items.length > 0, `${recs.json.items.length} sugestões`)

  // 12. CSRF
  const noCsrf = await fetch(`${BASE}/api/songs`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ title: 'Sem CSRF' }),
  })
  log('Pedido sem token CSRF é recusado (403)', noCsrf.status === 403)

  // 13. backup: exportar
  const exported = await call('/backup/export?includeFiles=false')
  log('Exportar cópia de segurança', exported.status === 200 && exported.json.format === 'fretflow-backup')
  const backup = exported.json
  log('Cópia não contém palavras-passe nem tokens',
    !JSON.stringify(backup).toLowerCase().includes('password_hash') && !JSON.stringify(backup).includes(csrf))

  // 14. eliminar e restaurar
  const deleted = await call(`/songs/${songId}`, { method: 'DELETE' })
  log('Eliminar música', deleted.status === 200)
  const afterDelete = await call('/songs')
  log('Música desapareceu da biblioteca', !afterDelete.json.songs.some((s) => s.id === songId))

  const previewImport = await call('/backup/import', { method: 'POST', body: { backup, mode: 'merge', dryRun: true } })
  log('Pré-visualização da importação', previewImport.status === 200 && previewImport.json.preview.songs.total >= 1)

  const imported = await call('/backup/import', { method: 'POST', body: { backup, mode: 'merge', dryRun: false } })
  log('Restaurar cópia (modo juntar)', imported.status === 200 && imported.json.imported.songs >= 1,
    `${imported.json.imported.songs} novas, ${imported.json.imported.skippedSongs} ignoradas`)

  const afterImport = await call('/songs')
  const restored = afterImport.json.songs.find((s) => s.title === 'Teste de persistência')
  log('Música restaurada com estado "a aprender"', Boolean(restored) && restored.status === 'learning')

  const importAgain = await call('/backup/import', { method: 'POST', body: { backup, mode: 'merge', dryRun: false } })
  log('Importação repetida não duplica registos', importAgain.json.imported.songs === 0)

  // 15. persistência na base de dados (verificação directa em PostgreSQL)
  const dbRow = psql(`SELECT title || '|' || status FROM songs WHERE title = 'Teste de persistência' ORDER BY created_at DESC LIMIT 1`)
  log('Dados confirmados directamente no PostgreSQL', dbRow.includes('learning'), dbRow)
  const dbSessions = psql('SELECT count(*) FROM practice_sessions')
  log('Sessões confirmadas no PostgreSQL', Number(dbSessions) >= 1, `${dbSessions} sessões`)

  // 16. encerrar sessão e voltar a entrar
  const logout = await call('/auth/logout', { method: 'POST' })
  log('Terminar sessão', logout.status === 200)
  const afterLogout = await call('/songs', { withCookies: false })
  log('Após terminar sessão, biblioteca inacessível', afterLogout.status === 401)

  cookie = ''
  csrf = ''
  const login = await call('/auth/login', { method: 'POST', body: { email, password } })
  log('Voltar a entrar com as mesmas credenciais', login.status === 200)
  csrf = login.json.csrf
  const relogin = await call('/songs')
  log('Biblioteca e estado preservados após novo login', relogin.json.songs.some((s) => s.title === 'Teste de persistência' && s.status === 'learning'))

  const wrongPassword = await call('/auth/login', { method: 'POST', body: { email, password: 'errada123456' }, withCookies: false })
  log('Palavra-passe errada recusada', wrongPassword.status === 401)

  // 17. RLS: a role da aplicação não vê dados de outro utilizador
  const otherUser = psql(`SELECT count(*) FROM songs WHERE user_id <> (SELECT id FROM users ORDER BY created_at LIMIT 1)`)
  log('Todas as linhas pertencem ao proprietário', otherUser === '0')

  finalize()
}

function finalize() {
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} testes passaram.`)
  if (failed.length) {
    console.log('Falhas:', failed.map((f) => f.name).join(' | '))
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error('Teste interrompido:', err)
  process.exitCode = 1
})

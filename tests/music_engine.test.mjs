// Testes do motor musical (Etapas 0 e 1): quota, cache, identificação e persistência.
// Corre contra servidor real + PostgreSQL real + uma MusicBrainz falsa local.
// Não gasta quota da MusicBrainz e não depende de rede externa.

const BASE = process.env.FF_BASE || 'http://127.0.0.1:3100'
const FAKE = process.env.FF_FAKE_MB || 'http://127.0.0.1:3199'
const ADMIN_DSN = process.env.FF_ADMIN_DSN || 'postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow'
const { execFileSync } = await import('node:child_process')

let cookies = ''
let csrf = ''
let pass = 0
const failures = []

function log(name, ok, extra = '') {
  if (ok) { pass += 1; console.log(`✅ ${name}${extra ? ` — ${extra}` : ''}`) }
  else { failures.push(name); console.log(`❌ ${name}${extra ? ` — ${extra}` : ''}`) }
}

async function call(path, { method = 'GET', body, withCsrf = true } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (cookies) headers.Cookie = cookies
  if (withCsrf && method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  })
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(';')
    if (pair.startsWith('ff_session=')) cookies = pair
  }
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  return { status: res.status, json }
}

const psql = (sql) => execFileSync('psql', [ADMIN_DSN, '-tAc', sql], { encoding: 'utf8' }).trim()

// ---------------------------------------------------------------- Etapa 0: fundação

const tables = psql(`select string_agg(table_name, ',' order by table_name) from information_schema.tables
  where table_schema='public' and table_name in ('sources','music_artists','music_works','music_recordings',
  'external_ids','source_search_cache','work_chords','work_scores','analysis_jobs','analysis_results',
  'playback_state','source_requests')`)
log('Migração 003 criou as 12 tabelas do motor musical',
  tables.split(',').length === 12, `${tables.split(',').length} tabelas`)

const chordCount = Number(psql('select count(*) from chords'))
const sourcesRows = psql('select count(*) from sources')
log('Tabelas antigas intactas (181 acordes preservados)', chordCount === 181, `chords=${chordCount}`)
log('Fontes semeadas com licença e flag comercial', Number(sourcesRows) === 9, `${sourcesRows} fontes`)

const nc = psql("select string_agg(id, ',') from sources where commercial_ok = false")
log('Chordonomicon marcado como não comercial', nc.includes('chordonomicon'), nc)

const migrations = psql('select name from schema_migrations order by name').split('\n').join(',')
log('Migrações registadas em ordem',
  migrations === '001_init.sql,002_discovery.sql,003_music_engine.sql,004_recording_year.sql,005_universal_catalog.sql,006_audio_analysis.sql',
  migrations)

// ---------------------------------------------------------------- autenticação e /api/sources

const anonSources = await fetch(`${BASE}/api/sources`, { headers: { Accept: 'application/json' } })
log('Sem sessão não há acesso às fontes (401)', anonSources.status === 401)

const email = `engine+${Date.now()}@fretflow.local`
const setup = await call('/auth/setup', { method: 'POST', body: { displayName: 'Motor', email, password: 'MotorTeste2026x' }, withCsrf: false })
csrf = setup.json?.csrf ?? ''
log('Conta criada', setup.status === 201 && Boolean(csrf))

const sources = await call('/api/sources'.replace('/api', ''))
const src = sources.json
log('/api/sources devolve a lista com atribuições',
  src?.sources?.length === 9 && src.sources.every((s) => s.license && s.attribution),
  src?.sources?.map((s) => s.id).join(','))
log('/api/sources avisa das fontes não comerciais',
  Array.isArray(src?.nonCommercialSources) && src.nonCommercialSources.includes('chordonomicon') && Boolean(src.notice))

// ---------------------------------------------------------------- Etapa 1: identificação

await fetch(`${FAKE}/__reset`)

const search = await call(`/catalog/search?q=wish%20you%20were%20here&artist=pink%20floyd`)
log('Pesquisa devolve candidatos agrupados por obra/artista',
  search.status === 200 && search.json?.candidates?.length === 2, `${search.json?.candidates?.length} grupos`)
log('Versões da mesma obra ficam num só resultado',
  search.json?.candidates?.[0]?.versionCount === 2,
  `${search.json?.candidates?.[0]?.versionCount} versões em «${search.json?.candidates?.[0]?.title}»`)

const best = search.json?.best
log('Melhor resultado identificado com margem',
  best?.title === 'Wish You Were Here' && best?.artist === 'Pink Floyd' && search.json.margin > 0,
  `margem ${search.json?.margin} · ${best?.artist}`)
log('A pesquisa devolve a gravação; a obra fica por resolver (como na fonte real)',
  Boolean(best?.mbRecordingId && best?.recordingId) && !best?.mbWorkId && !best?.workId,
  `gravação ${best?.mbRecordingId?.slice(0, 8)} · obra ${best?.mbWorkId ?? '—'}`)
log('Versões da mesma obra não contam como ambiguidade',
  search.json?.ambiguous === false && search.json?.versions >= 2,
  `versions=${search.json?.versions} · ambiguous=${search.json?.ambiguous}`)

const log1 = await (await fetch(`${FAKE}/__log`)).json()
log('User-Agent identificativo enviado à fonte',
  log1.length === 1 && /^FretFlow\/2\.0 \(/.test(log1[0].userAgent), log1[0]?.userAgent)

// cache: segunda pesquisa igual não deve originar pedido novo
const second = await call(`/catalog/search?q=wish%20you%20were%20here&artist=pink%20floyd`)
const log2 = await (await fetch(`${FAKE}/__log`)).json()
log('Segunda pesquisa sai da cache (sem novo pedido)', second.json?.cached === true && log2.length === 1,
  `pedidos à fonte: ${log2.length}`)

const firstRecMbid = search.json?.candidates?.[0]?.mbRecordingId

const cacheRows = psql("select count(*) from source_search_cache where source='musicbrainz'")
log('Cache de pesquisas guardada no PostgreSQL', Number(cacheRows) >= 1, `${cacheRows} entradas`)

// ---------------------------------------------------------------- ambiguidade e vazio

const amb = await call('/catalog/search?q=AMBIGUOUS%20teste')
log('Candidatos com a mesma pontuação são marcados ambíguos',
  amb.status === 200 && amb.json?.ambiguous === true, `margem ${amb.json?.margin}`)

const empty = await call('/catalog/search?q=EMPTY%20teste%20sem%20resultados')
log('Sem resultados devolve lista vazia e best=null',
  empty.status === 200 && Array.isArray(empty.json?.candidates) && empty.json.candidates.length === 0 && empty.json.best === null)

// ---------------------------------------------------------------- artistas seguidos influenciam

const beforeRank = await call('/catalog/search?q=wish%20you%20were%20here')
log('Sem artistas seguidos, o empate fica marcado como ambíguo',
  beforeRank.json?.ambiguous === true, `melhor: ${beforeRank.json?.best?.artist}`)

await call('/me/artists', { method: 'POST', body: { name: 'Outra Banda Qualquer' } })
const afterRank = await call('/catalog/search?q=wish%20you%20were%20here')
log('Seguir um artista muda a identificação para essa versão',
  afterRank.json?.best?.artist === 'Outra Banda Qualquer',
  `melhor: ${afterRank.json?.best?.artist} · conhecido=${afterRank.json?.best?.match?.known}`)

// ---------------------------------------------------------------- obra da gravação a pedido

const recMbid = firstRecMbid
const work1 = await call(`/catalog/recordings/${recMbid}/work`)
log('Obra de uma gravação resolvida a pedido',
  work1.status === 200 && work1.json?.available === true && work1.json?.workMbid === 'cccccccc-3333-4333-8333-333333333333',
  `${work1.json?.title} · cache=${work1.json?.cached}`)
log('Primeira resolução faz um pedido e fica registada',
  work1.json?.cached === false && Number(psql("select count(*) from source_requests where url like '%/recording/%'")) >= 1)

const work2 = await call(`/catalog/recordings/${recMbid}/work`)
log('Segunda consulta sai da base de dados, sem novo pedido à fonte',
  work2.status === 200 && work2.json?.cached === true)

const badMbid = await call('/catalog/recordings/nao-e-um-mbid/work')
log('MBID inválido é recusado (400)', badMbid.status === 400, badMbid.json?.error)

const lookups = psql("select count(*) from source_requests where url like '%/recording/%'")
log('Consultas directas ficam registadas para auditar a quota', Number(lookups) >= 1, `${lookups} consultas`)

// ---------------------------------------------------------------- quota e degradação

const t0 = Date.now()
await call('/catalog/search?q=outra%20coisa%20qualquer')
const t1 = Date.now()
await call('/catalog/search?q=mais%20uma%20pesquisa')
const t2 = Date.now()
const gap = t2 - t1
log('Pedidos serializados com intervalo mínimo (≥250 ms no teste)', gap >= 250,
  `${gap} ms entre pedidos`)

const fail = await call('/catalog/search?q=FAIL503%20teste')
log('503 da fonte devolve erro tratável (sem inventar resultados)',
  fail.status === 503 && fail.json?.degraded === true && !fail.json?.candidates,
  `${fail.status} · ${fail.json?.error?.slice(0, 60)}`)

const duringCooldown = await call('/catalog/search?q=depois%20do%20503')
log('Após 503 há período de silêncio (não insiste na fonte)',
  duringCooldown.status === 503 && /abrandar|limitar/i.test(duringCooldown.json?.error ?? ''),
  duringCooldown.json?.error)

const status = await call('/catalog/status')
log('Estado da fonte exposto com quota e política',
  status.status === 200 && status.json?.musicbrainz?.userAgent && status.json?.policy?.rateLimit,
  `${status.json?.queue?.failures} falhas · ${status.json?.queue?.cooldownUntil ? 'em cooldown' : 'activo'}`)

const reqs = psql("select count(*) from source_requests where source_id='musicbrainz'")
log('Pedidos à fonte registados para diagnóstico', Number(reqs) >= 2, `${reqs} registos`)

const short = await call('/catalog/search?q=a')
log('Pesquisa demasiado curta é recusada (400)', short.status === 400, short.json?.error)

// ---------------------------------------------------------------- persistência no PostgreSQL

const artists = psql('select count(*) from music_artists')
const worksCount = psql('select count(*) from music_works')
const recs = psql('select count(*) from music_recordings')
log('Artistas, obras e gravações guardados', Number(artists) >= 2 && Number(worksCount) >= 1 && Number(recs) >= 3,
  `${artists} artistas · ${worksCount} obras · ${recs} gravações`)

const isrc = psql("select string_agg(isrcs[1], ',') from music_recordings where cardinality(isrcs) > 0")
log('ISRC preservado nas gravações', String(isrc).includes('GBN9Y7900001'), isrc)

const partial = psql("select coalesce(first_release_date::text,'—')||'/'||coalesce(first_release_year::text,'—') from music_recordings where mbid = 'aaaaaaaa-1111-4111-8111-111111111113'")
log('Data parcial da fonte ("2011") guardada como ano, sem inventar mês/dia',
  partial === '—/2011', partial)

const extIds = psql("select count(*) from external_ids where source='musicbrainz'")
log('Identificadores externos registados', Number(extIds) >= 3, `${extIds} ligações`)

const resolvedWorkId = work1.json?.workId
const entry = await call(`/catalog/entries/${resolvedWorkId}`)
log('Ficha da obra por id local, com gravações associadas',
  entry.status === 200 && entry.json?.work?.mbid === work1.json?.workMbid && entry.json.recordings.length >= 1,
  `${entry.json?.recordings?.length} gravações · acordes: ${entry.json?.chords?.length ?? 0}`)
log('Obra sem dados de acordes diz que não tem (não inventa)',
  Array.isArray(entry.json?.chords) && entry.json.chords.length === 0)

const byMbid = await call(`/catalog/entries/${work1.json?.workMbid}`)
log('Ficha acessível também pelo MBID', byMbid.status === 200 && byMbid.json?.work?.id === resolvedWorkId)

const missing = await call('/catalog/entries/nao-existe')
log('Obra inexistente devolve 404', missing.status === 404)

// ---------------------------------------------------------------- regressões

const songs = await call('/songs')
log('Biblioteca pessoal continua acessível', songs.status === 200 && Array.isArray(songs.json?.songs))
const feed = await call('/feed')
log('Feed continua a devolver secções', feed.status === 200 && feed.json?.sections?.length >= 5,
  `${feed.json?.sections?.length} secções`)
const discover = await call('/discover/search?q=nirvana')
log('Pesquisa interna continua a funcionar', discover.status === 200 && discover.json?.groups?.length >= 2)

console.log(`\n${pass}/${pass + failures.length} testes passaram.`)
if (failures.length) { console.log('Falhas:', failures.join(' | ')); process.exit(1) }

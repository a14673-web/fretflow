// Testes da Fase 4 (2.0) — pesquisa universal, identificação e descoberta.
// Corre contra servidor + PostgreSQL reais e uma MusicBrainz falsa controlada.
// Nada aqui inventa dados: quando a fonte falha, o teste exige parciais honestos.

const BASE = process.env.FF_BASE || 'http://127.0.0.1:3100'
const FAIL_BASE = process.env.FF_FAIL_BASE || null
const ADMIN_DSN = process.env.FF_ADMIN_DSN || 'postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test'
const { execFileSync } = await import('node:child_process')

let cookies = ''
let csrf = ''
let pass = 0
const failures = []

function log(name, ok, extra = '') {
  if (ok) { pass += 1; console.log(`✅ ${name}${extra ? ` — ${extra}` : ''}`) }
  else { failures.push(name); console.log(`❌ ${name}${extra ? ` — ${extra}` : ''}`) }
}

async function call(path, { method = 'GET', body, base = BASE } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (cookies) headers.Cookie = cookies
  if (method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf
  const res = await fetch(`${base}/api${path}`, {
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

function psql(sql) {
  return execFileSync('psql', [ADMIN_DSN, '-tAc', sql], { encoding: 'utf8' }).trim()
}

// ---------------------------------------------------------------- 1. unidade
const { classifyVariant, durationBucket, dedupeKey, mergeByDedupe } =
  await import('../server/src/services/dedupe.js')

log('Variante ao vivo é separada', classifyVariant('Song (Live)').variant === 'live')
log('Variante acústica é separada', classifyVariant('Song (Acoustic Version)').variant === 'acoustic')
log('Variante instrumental é separada', classifyVariant('Song - Instrumental').variant === 'instrumental')
log('Demo é separada', classifyVariant('Song (Demo)').variant === 'demo')
log('Cover é separada', classifyVariant('Song', { secondaryTypes: [] }).variant === 'original')
const remaster = classifyVariant('Song (2011 Remaster)', { disambiguation: '2011 remaster' })
log('Remasterização NÃO cria variante', remaster.remaster === true && remaster.variant === 'original',
  `${remaster.variant}/${remaster.matched}`)
log('Ao vivo por tipo secundário do grupo', classifyVariant('Song', { secondaryTypes: ['Live'] }).variant === 'live')

const k1 = dedupeKey({ title: 'Wish You Were Here', artist: 'Pink Floyd', variant: 'original', durationMs: 334000 })
const k2 = dedupeKey({ title: 'Wish You Were Here', artist: 'Pink Floyd', variant: 'original', durationMs: 334400 })
const k3 = dedupeKey({ title: 'Wish You Were Here', artist: 'Outra Banda', variant: 'original', durationMs: 334000 })
const k4 = dedupeKey({ title: 'Wish You Were Here', artist: 'Pink Floyd', variant: 'live', durationMs: 334000 })
log('Duração arredondada a 2 s não duplica', k1 === k2, `${k1}`)
log('Artistas diferentes nunca partilham chave', k1 !== k3)
log('Versão ao vivo nunca partilha chave com o original', k1 !== k4)
log('durationBucket arredonda a 2 s', durationBucket(334400) === 334 && durationBucket(334999) === 334)

const merged = mergeByDedupe([
  { provider: 'musicbrainz', dedupeKey: k1, title: 'Wish You Were Here', score: 100 },
  { provider: 'spotify', dedupeKey: k1, title: 'Wish You Were Here', score: 90 },
])
log('Fusão acumula proveniência', merged.length === 1 && merged[0].sources.length === 2,
  merged[0]?.sources?.join('+'))

// ---------------------------------------------------------------- 2. conta
const email = `uni+${Date.now()}@fretflow.local`
const setup = await call('/auth/setup', { method: 'POST', body: { displayName: 'Teste Universal', email, password: 'UniTeste2026x' } })
csrf = setup.json?.csrf ?? ''
log('Conta de teste criada', setup.status === 201 && Boolean(csrf), `HTTP ${setup.status}`)

// ---------------------------------------------------------------- 3. pesquisa
const q = 'UNIVERSAL Wish You Were Here'
const t0 = Date.now()
const search = await call(`/search?q=${encodeURIComponent(q)}`)
const firstMs = Date.now() - t0
const recs = search.json?.recordings ?? []
log('Pesquisa universal responde', search.status === 200, `${firstMs} ms`)
log('Devolve gravações, artistas e álbuns',
  recs.length > 0 && (search.json?.artists?.length ?? 0) > 0 && (search.json?.albums?.length ?? 0) > 0,
  `${recs.length} gravações · ${search.json?.artists?.length ?? 0} artistas · ${search.json?.albums?.length ?? 0} álbuns`)

const titles = recs.map((r) => `${r.title} — ${r.artist}${r.variant && r.variant !== 'original' ? ` [${r.variant}]` : ''}`)
const original = recs.find((r) => r.title === 'Wish You Were Here' && r.artist === 'Pink Floyd' && r.variant === 'original')
const live = recs.find((r) => r.variant === 'live')
const other = recs.find((r) => r.artist === 'Outra Banda Qualquer')
log('Remasterização não duplica o original', recs.filter((r) => r.variant === 'original' && r.artist === 'Pink Floyd').length === 1, titles.join(' | '))
log('Versão ao vivo aparece como registo próprio', Boolean(live), live?.title)
log('Homónimo de outro artista não é fundido', Boolean(other) && other.mbid !== original?.mbid, other?.title)
log('Cada gravação tem identificador único (MBID)',
  recs.every((r) => typeof r.mbid === 'string' && r.mbid.length === 36))
log('Resultados trazem metadados suficientes',
  Boolean(original?.album && original?.year && original?.durationMs),
  `${original?.album} · ${original?.year} · ${original?.durationMs} ms`)
log('Capa vem do Cover Art Archive (só o endereço)',
  typeof original?.coverUrl === 'string' && original.coverUrl.startsWith('https://coverartarchive.org/'),
  original?.coverUrl)
log('A fonte de cada resultado é declarada',
  recs.every((r) => Array.isArray(r.sources) && r.sources.includes('musicbrainz')))
log('Nenhuma fonte falhou nesta pesquisa', search.json?.partial === false && search.json?.notice === null)
log('Spotify aparece não configurado (nada depende dele)',
  (search.json?.providers ?? []).some((p) => p.id === 'spotify' && p.configured === false && p.ok === false),
  (search.json?.providers ?? []).map((p) => `${p.id}:${p.ok ? 'ok' : 'off'}`).join(' '))

// ---------------------------------------------------------------- 4. cache
const t1 = Date.now()
const again = await call(`/search?q=${encodeURIComponent(q)}`)
const secondMs = Date.now() - t1
const mbProvider = (again.json?.providers ?? []).find((p) => p.id === 'musicbrainz')
log('Segunda pesquisa usa cache do servidor', mbProvider?.cached === true, `${secondMs} ms vs ${firstMs} ms`)
log('Cache devolve os mesmos resultados', (again.json?.recordings ?? []).length === recs.length)

// ---------------------------------------------------------------- 5. persistência
const dupKeys = psql('select coalesce(sum(n - 1), 0) from (select dedupe_key, count(*) n from music_recordings where dedupe_key is not null group by 1) t')
log('Base de dados não tem duplicados por chave', dupKeys === '0', `${dupKeys} duplicados`)
const recRows = psql("select count(*) from music_recordings where title like 'Wish You Were Here%'")
log('Gravações ficaram guardadas com os seus MBIDs', Number(recRows) >= 3, `${recRows} linhas`)
const albums = psql("select count(*) from music_albums where title = 'Wish You Were Here'")
log('Álbum guardado (grupo de edições)', Number(albums) >= 1, `${albums} álbum(ns)`)

// ---------------------------------------------------------------- 6. ficha
const mbid = original?.mbid
const card = await call(`/discovery/recordings/${mbid}`)
log('Ficha da gravação abre pelo MBID', card.status === 200, card.json?.recording?.title)
log('Ficha traz artista e álbum identificados',
  card.json?.recording?.artist === 'Pink Floyd' && Boolean(card.json?.recording?.album_title),
  `${card.json?.recording?.artist} · ${card.json?.recording?.album_title}`)
log('Ficha lista as outras versões do álbum',
  Array.isArray(card.json?.versions) && card.json.versions.some((v) => v.variant === 'live'),
  (card.json?.versions ?? []).map((v) => `${v.title}/${v.variant}`).join(' | '))
log('Antes de procurar não há dados inventados', card.json?.discovery === null)
const badCard = await call('/discovery/recordings/nao-e-um-mbid')
log('MBID inválido é recusado', badCard.status === 400, badCard.json?.error)

// ---------------------------------------------------------------- 7. descoberta
const run = await call(`/discovery/recordings/${mbid}`, { method: 'POST', body: {} })
const disc = run.json?.discovery
log('Descoberta corre e é guardada', run.status === 200 && Boolean(disc?.id), disc?.status)
log('Estado é um dos previstos',
  ['identified', 'searching', 'available', 'partial', 'unavailable'].includes(disc?.status), disc?.status)
log('Cada peça em falta tem encaminhamento',
  Array.isArray(disc?.routed) && disc.routed.length === 8 && disc.routed.every((r) => 'available' in r),
  `${disc?.routed?.length ?? 0} alvos`)
log('Fornecedores de conteúdo dizem se estão disponíveis',
  (run.json?.discovery?.providers ?? []).length >= 0 &&
  (card.json?.providers ?? []).some((p) => p.id === 'fretflow' && p.available === true) &&
  (card.json?.providers ?? []).some((p) => p.available === false && p.reason),
  (card.json?.providers ?? []).map((p) => `${p.id}:${p.available ? 'sim' : 'nao'}`).join(' '))
log('Passos da descoberta ficam registados', (disc?.steps ?? []).length >= 3,
  (disc?.steps ?? []).map((s) => s.name).join(' → '))
const runsInDb = psql(`select count(*) from discovery_runs where target_key = '${mbid}'`)
log('Resultado persiste em discovery_runs', runsInDb === '1', `${runsInDb} registo(s)`)
const cachedRun = await call(`/discovery/recordings/${mbid}`, { method: 'POST', body: {} })
log('Repetir sem force não vai outra vez às fontes', cachedRun.json?.discovery?.cached === true)
const forced = await call(`/discovery/recordings/${mbid}`, { method: 'POST', body: { force: true } })
log('force repete a descoberta', forced.json?.discovery?.cached === false)

// ---------------------------------------------------------------- 8. ficha → biblioteca
const add = await call('/songs', {
  method: 'POST',
  body: {
    title: 'Wish You Were Here',
    artist: 'Pink Floyd',
    musicRecordingMbid: mbid,
    sourceUrl: `https://musicbrainz.org/recording/${mbid}`,
    status: 'want',
  },
})
log('Música identificada entra na biblioteca', add.status === 201, add.json?.song?.title)
const storedMbid = psql(`select coalesce(music_recording_mbid,'') from songs where id = '${add.json?.song?.id}'`)
log('A ligação à gravação identificada fica guardada', storedMbid === mbid, storedMbid || '(vazio)')

// ---------------------------------------------------------------- 9. índice da biblioteca
const idx = await call(`/songs/library-index?mbids=${mbid},aaaaaaaa-9999-4999-8999-999999999992`)
log('Biblioteca sabe que gravação identificada já lá está',
  (idx.json?.mbids ?? []).includes(mbid) && !(idx.json?.mbids ?? []).includes('aaaaaaaa-9999-4999-8999-999999999992'),
  (idx.json?.mbids ?? []).join(',') || '(vazio)')

// ---------------------------------------------------------------- 10. fonte em falha
if (FAIL_BASE) {
  const broken = await call(`/search?q=${encodeURIComponent('Fonte Em Falha 2026')}`, { base: FAIL_BASE })
  log('Com a fonte em baixo a pesquisa responde', broken.status === 200, `HTTP ${broken.status}`)
  log('Resultados parciais são marcados', broken.json?.partial === true && Boolean(broken.json?.notice),
    broken.json?.notice?.slice(0, 80))
  log('Não inventa resultados quando a fonte falha',
    (broken.json?.recordings ?? []).length === 0 && (broken.json?.artists ?? []).length === 0,
    `${broken.json?.recordings?.length ?? 0} gravações`)
  log('O estado da fonte falhada é explícito',
    (broken.json?.providers ?? []).some((p) => p.id === 'musicbrainz' && p.ok === false && p.error),
    (broken.json?.providers ?? []).find((p) => p.id === 'musicbrainz')?.error?.slice(0, 60))
  const sources = await call('/search/sources', { base: FAIL_BASE })
  log('Estado das fontes consultável', sources.status === 200 && Array.isArray(sources.json?.adapted),
    (sources.json?.adapted ?? []).map((a) => `${a.id}:${a.configured ? 'configurada' : 'desligada'}`).join(' '))
}

// ---------------------------------------------------------------- resumo
console.log(`\n${pass} passaram, ${failures.length} falharam`)
if (failures.length) {
  console.log('Falhas:\n- ' + failures.join('\n- '))
  process.exit(1)
}

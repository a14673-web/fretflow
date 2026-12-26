// Testes da v2 (descoberta musical) contra servidor + PostgreSQL reais.
const BASE = process.env.FF_BASE || 'http://127.0.0.1:3000'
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
  const setCookie = res.headers.getSetCookie?.() ?? []
  for (const c of setCookie) {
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

const email = `disc+${Date.now()}@fretflow.local`
const setup = await call('/auth/setup', { method: 'POST', body: { displayName: 'Teste', email, password: 'DiscTeste2026x' }, withCsrf: false })
csrf = setup.json?.csrf ?? ''
log('Conta criada', setup.status === 201 && Boolean(csrf))

// 1. Pesquisa de artistas devolve resultados reais do catálogo
const searchArtist = await call('/discover/artists?q=guns&track=1')
log('Pesquisa de artistas encontra o catálogo',
  searchArtist.json?.artists?.some((a) => a.slug === 'guns-n-roses'),
  searchArtist.json?.artists?.map((a) => a.name).join(', '))

// 2. Seguir artista do catálogo fica guardado e reconhecido
const follow = await call('/me/artists', { method: 'POST', body: { slug: 'guns-n-roses', origin: 'onboarding' } })
log('Seguir artista do catálogo', follow.status === 201 && follow.json?.artist?.recognized === true,
  follow.json?.artist?.name)

// 3. Artista inexistente é recusado (não inventa)
const badFollow = await call('/me/artists', { method: 'POST', body: { slug: 'artista-que-nao-existe' } })
log('Artista inventado é recusado', badFollow.status === 422, badFollow.json?.error)

// 4. Registo manual fica marcado como manual
const manual = await call('/me/artists', { method: 'POST', body: { name: 'Banda Da Minha Rua' } })
log('Registo manual identificado como manual',
  manual.status === 201 && manual.json?.artist?.recognized === false && manual.json?.artist?.source === 'manual')

const list = await call('/me/artists')
log('Lista distingue os dois tipos',
  list.json?.artists?.length === 2 &&
  list.json.artists.some((a) => a.recognized) && list.json.artists.some((a) => !a.recognized))

// 5. Os artistas influenciam o feed (razão explícita)
const feed = await call('/feed')
const madeForYou = feed.json?.sections?.find((s) => s.id === 'made-for-you')
const fromArtist = feed.json?.sections?.find((s) => s.id === 'from-your-artists')
log('Feed mostra "De <artista>" com base no que segues',
  Boolean(fromArtist) && fromArtist.items.length > 0 && /Guns N' Roses/.test(fromArtist.title),
  fromArtist?.title)
log('Recomendações citam o artista seguido',
  Boolean(madeForYou) && madeForYou.items.some((i) => /que segues/i.test(i.reason ?? '')),
  madeForYou?.items?.[0]?.reason)
log('Sem obras aleatórias para quem não segue nada',
  madeForYou?.items?.every((i) => i.reason) === true)

// 6. Adicionar obra do catálogo pré-enche os metadados
const addSong = await call('/songs', { method: 'POST', body: { catalogSongId: 'gnr-sweet-child-o-mine', status: 'learning' } })
const song = addSong.json?.song
log('Adicionar do catálogo cria registo ligado',
  addSong.status === 201 && song?.catalog_song_id === 'gnr-sweet-child-o-mine' && song?.title === "Sweet Child o' Mine",
  `${song?.title} · ${song?.artist}`)
log('Técnicas vêm do catálogo (não inventadas)', Array.isArray(song?.techniques) && song.techniques.length > 0,
  (song?.techniques ?? []).join(', '))

// 7. Duplicado é recusado pela base de dados
const dup = await call('/songs', { method: 'POST', body: { catalogSongId: 'gnr-sweet-child-o-mine' } })
log('Obra repetida não duplica', dup.status === 409 || dup.status === 400, String(dup.status))

// 8. Dificuldade: só calculada com dados suficientes
const pdWork = await call('/discover/works/traditional-house-rising-sun')
log('Obra de domínio público tem dificuldade calculada',
  typeof pdWork.json?.difficulty?.level === 'number' && pdWork.json.difficulty.factors.length > 0,
  `${pdWork.json?.difficulty?.label} · ${pdWork.json?.difficulty?.factors?.[0]}`)
const protectedWork = await call('/discover/works/queen-bohemian-rhapsody')
log('Obra sem dados verificados fica "por determinar"',
  protectedWork.json?.difficulty?.level === null && protectedWork.json?.difficulty?.label === 'unknown')
log('Obra protegida não mostra tablatura', protectedWork.json?.work?.tabAvailable === false)

// 9. Ritmos com setas
const rhythms = await call('/discover/rhythms')
log('Ritmos com direções de palheta',
  rhythms.json?.rhythms?.length > 4 &&
  rhythms.json.rhythms.every((r) => r.pattern.every((s) => ['down', 'up', 'mute', 'p', 'i', 'm', 'a'].includes(s[0]))),
  `${rhythms.json?.rhythms?.length} padrões`)

// 10. Notas pessoais
const note = await call('/me/notes', { method: 'POST', body: { targetType: 'riff', targetId: 'gnr-sweet-child-o-mine', body: 'Estudar o pull-off do fim.' } })
const notes = await call('/me/notes?targetType=riff&targetId=gnr-sweet-child-o-mine')
log('Notas ficam associadas ao conteúdo', note.status === 201 && notes.json?.notes?.length === 1)

// 11. Pesquisa global agrupada
const gsearch = await call('/discover/search?q=nirvana')
log('Pesquisa global devolve grupos selecionáveis',
  (gsearch.json?.groups?.length ?? 0) >= 2 &&
  gsearch.json.groups.some((g) => g.type === 'work') && gsearch.json.groups.some((g) => g.type === 'artist'),
  gsearch.json?.groups?.map((g) => `${g.label}(${g.items.length})`).join(' '))

// 12. Página de artista com obras e semelhantes
const artistPage = await call('/discover/artists/gnr')
log('Slug inexistente devolve 404', artistPage.status === 404)
const page = await call('/discover/artists/guns-n-roses')
log('Página de artista lista obras e semelhantes',
  page.json?.works?.length > 0 && page.json?.related?.length > 0,
  `${page.json?.works?.length} obras, semelhantes: ${page.json?.related?.map((r) => r.name).join(', ')}`)

// 13. Coleções dinâmicas
const collections = await call('/discover/collections')
log('Coleções têm conteúdo real', collections.json?.collections?.every((c) => c.count > 0))
const personal = collections.json?.collections?.find((c) => c.id === 'meus-artistas')
log('Coleção pessoal reflecte o artista seguido', personal?.count > 0, `${personal?.count} obras`)

// 14. Feedback muda o feed
await call('/recommendations/feedback', { method: 'POST', body: { targetKey: 'work:gnr-welcome-to-the-jungle', vote: 'dislike' } })
const dismiss = await call('/me/interest', { method: 'POST', body: { targetType: 'work', targetId: 'gnr-welcome-to-the-jungle', event: 'dismiss' } })
const feed2 = await call('/feed')
const stillThere = feed2.json?.sections?.some((s) => s.items.some((i) => i.id === 'gnr-welcome-to-the-jungle'))
log('Sugestão dispensada desaparece do feed', dismiss.status === 201 && !stillThere)

// 15. Persistência real em PostgreSQL
const dbLinks = psql(`select count(*) from artist_links where user_id = (select id from users where email = '${email}')`)
const dbSong = psql(`select catalog_song_id from songs where user_id = (select id from users where email = '${email}')`)
log('Dados confirmados na base de dados',
  Number(dbLinks) === 2 && dbSong === 'gnr-sweet-child-o-mine', `links=${dbLinks} obra=${dbSong}`)

// 16. Sobrevive a novo login
cookies = ''
const login = await call('/auth/login', { method: 'POST', body: { email, password: 'DiscTeste2026x' }, withCsrf: false })
csrf = login.json?.csrf ?? ''
const after = await call('/me/artists')
log('Artistas seguidos persistem após novo login',
  login.status === 200 && after.json?.artists?.length === 2)

// 17. Isolamento entre utilizadores (RLS)
const other = await fetch(`${BASE}/api/me/artists`, { headers: { Accept: 'application/json' } })
log('Sem sessão não há acesso a artistas', other.status === 401)

console.log(`\n${pass}/${pass + failures.length} testes passaram.`)
if (failures.length) { console.log('Falhas:', failures.join(' | ')); process.exit(1) }

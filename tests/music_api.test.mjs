// Fase 6 — API do motor musical contra servidor e PostgreSQL reais.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = process.env.FF_BASE || 'http://127.0.0.1:3106'
const ADMIN_DSN = process.env.FF_ADMIN_DSN || 'postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_music_test'
let cookie = ''
let csrf = ''
const results = []

function log(name, ok, extra = '') {
  results.push({ name, ok })
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`)
}
const psql = (sql) => execFileSync('psql', [ADMIN_DSN, '-At', '-c', sql], { encoding: 'utf8' }).trim()

async function call(path, { method = 'GET', body, raw, contentType } = {}) {
  const h = { Accept: 'application/json' }
  if (raw !== undefined) h['Content-Type'] = contentType ?? 'application/octet-stream'
  else if (body !== undefined) h['Content-Type'] = 'application/json'
  if (cookie) h.Cookie = cookie
  if (csrf && method !== 'GET') h['X-CSRF-Token'] = csrf
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: h, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  })
  const setCookie = res.headers.getSetCookie?.() ?? []
  if (setCookie.length) cookie = setCookie.map((c) => c.split(';')[0]).join('; ')
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  return { status: res.status, json, text }
}

const email = `motor+${Date.now()}@fretflow.local`
const password = 'FretFlow2026teste'

async function main() {
  const anon = await call('/music/chords', { method: 'GET' })
  log('Biblioteca de acordes exige sessão', anon.status === 401)

  const setup = await call('/auth/setup', { method: 'POST', body: { email, password, displayName: 'Motor 2' } })
  csrf = setup.json?.csrf
  log('Conta criada para os testes do motor', [200, 201].includes(setup.status))

  // ------------------------------------------------------------- biblioteca
  const lib = await call('/music/library')
  log('Estado da biblioteca: 228 acordes, 19 qualidades',
    lib.status === 200 && lib.json.library.chords === 228 && lib.json.library.qualities === 19,
  JSON.stringify(lib.json?.library))

  const chords = await call('/music/chords?limit=400')
  log('Lista devolve todos os acordes com posição tocável',
    chords.json.chords.length === 228 && chords.json.chords.every((c) => c.validPositions > 0),
  `${chords.json.total} acordes`)

  const cMaj7 = await call('/music/chords/CM7')
  log('Aceita nomenclatura alternativa e normaliza o nome', cMaj7.json?.chord?.name === 'Cmaj7',
    `${cMaj7.json?.chord?.name} · ${cMaj7.json?.chord?.aliases?.join(', ')}`)
  log('Acorde traz notas, intervalos e construção',
    cMaj7.json?.chord?.notes?.join(',') === 'C,E,G,B' && cMaj7.json?.chord?.intervals?.length === 4,
    cMaj7.json?.chord?.construction)
  log('Posições trazem trastes, dedos, pestanas e origem',
    cMaj7.json?.chord?.positions?.every((p) => p.frets.length === 6 && p.fingers.length === 6
      && Array.isArray(p.barres) && ['catalog', 'computed'].includes(p.source)))
  log('Alternativas de posição são devolvidas', cMaj7.json?.chord?.positions?.length >= 2,
    `${cMaj7.json?.chord?.positions?.length} posições`)
  log('Bemol é aceite (Bb = A#)', (await call('/music/chords/Bb')).json?.chord?.root === 'A#')
  log('Acorde inexistente devolve 404', (await call('/music/chords/H7')).status === 404)

  const dropD = await call('/music/chords/G?tuning=dropD')
  log('Afinação alternativa muda as posições', dropD.status === 200 && dropD.json.chord.positions.length > 0,
    dropD.json?.chord?.positions?.[0]?.frets?.join(','))
  const capoed = await call('/music/chords/C?capo=3')
  log('Capotraste é aceite e as posições são geradas para ele',
    capoed.status === 200 && capoed.json.chord.capo === 3,
    `${capoed.json?.chord?.positions?.length} posições com capo 3`)
  log('Afinação inválida é recusada com a lista de opções',
    (await call('/music/chords/C?tuning=viola')).status === 400)

  // ---------------------------------------------------------------- ritmos
  const rhythms = await call('/music/rhythms')
  log('Padrões de ritmo incluem subdivisões, acentos e pausas',
    rhythms.json.rhythms.length >= 6 && rhythms.json.rhythms.every((r) => r.subdivision >= 4
      && r.pattern.every((s) => ['D', 'U', '-'].includes(s.stroke))),
  `${rhythms.json.rhythms.length} padrões`)
  log('Ritmos são declarados como sugestão (não verificados)',
    rhythms.json.rhythms.every((r) => r.basis === 'suggestion' && /sugest/i.test(r.basisLabel)))
  log('Cada ritmo declara a origem/licença', rhythms.json.rhythms.every((r) => r.origin))

  // ------------------------------------------------------------ progressões
  const song = await call('/songs', {
    method: 'POST',
    body: { title: 'Progressão de teste', artist: 'FretFlow', bpm: 96, chords: ['C', 'G', 'Am', 'F'], progression: 'C G Am F', songKey: 'C major' },
  })
  const songId = song.json?.song?.id
  log('Música de teste criada', Boolean(songId))

  const progression = await call(`/music/progressions/song/${songId}`)
  const steps = progression.json?.progression?.steps ?? []
  log('Progressão mantém a ordem e os acordes', steps.map((s) => s.displayChord).join(' ') === 'C G Am F',
    steps.map((s) => s.displayChord).join(' '))
  log('Progressão diz de onde vêm os acordes e como foram temporizados',
    progression.json.progression.basisLabel.includes('ti')
    && /um acorde por compasso/i.test(progression.json.progression.timingLabel))
  log('Cada passo traz posição e alternativas', steps.every((s) => s.voicing || !s.available),
    steps.map((s) => `${s.displayChord}:${s.alternatives.length}`).join(' '))

  const up = await call(`/music/progressions/song/${songId}?transpose=2`)
  log('Transposição atualiza acordes e diagramas',
    up.json.progression.steps.map((s) => s.displayChord).join(' ') === 'D A Bm G'
    && up.json.progression.steps.every((s) => s.voicing === null || s.voicing.frets.length === 6),
  up.json.progression.steps.map((s) => s.displayChord).join(' '))
  log('Transposição é reversível',
    up.json.progression.steps.map((s) => s.originalChord).join(' ') === 'C G Am F')

  const transposeApi = await call('/music/progressions/transpose', { method: 'POST', body: { chords: ['C', 'Am7', 'F#dim'], semitones: -3 } })
  log('Transposição direta de lista funciona', transposeApi.json.chords.map((c) => c.to).join(' ') === 'A F#m7 D#dim',
    transposeApi.json.chords.map((c) => c.to).join(' '))

  // -------------------------------------------------- arranjo sugerido (tab)
  const suggested = await call('/music/tabs/suggested', {
    method: 'POST', body: { songId, rhythmId: 'd-du-udu', tuning: 'standard', capo: 0 },
  })
  log('Arranjo sugerido gerado a partir da música', suggested.status === 200
    && suggested.json.tab.basis === 'suggested-arrangement' && suggested.json.tab.barCount === 4,
  `${suggested.json?.tab?.barCount} compassos · ${suggested.json?.tab?.basisLabel}`)
  log('Arranjo avisa que não é transcrição',
    suggested.json.tab.limitations.some((l) => /não reproduz|não é uma transcrição/i.test(l)))
  log('Arranjo mostra acordes por compasso e batidas com direção',
    suggested.json.tab.bars.every((b) => b.chord && b.events.every((e) => ['D', 'U'].includes(e.stroke))))
  const manual = await call('/music/tabs/suggested', { method: 'POST', body: { chords: ['Em', 'C', 'G', 'D'], rhythmId: 'down-4' } })
  log('Arranjo a partir de acordes escritos à mão', manual.status === 200 && manual.json.tab.barCount === 4)
  log('Acorde inexistente no arranjo não inventa notas',
    (await call('/music/tabs/suggested', { method: 'POST', body: { chords: ['C', 'Xyz9'], rhythmId: 'down-4' } }))
      .json.tab.bars.slice(1).every((b) => b.events.length === 0))

  // ------------------------------------------------------- partituras
  const xmlFiles = [
    ['tests/fixtures/fretflow-exercicio-tab.musicxml', 'source-tab'],
    ['tests/fixtures/fretflow-exercicio.musicxml', 'computed-positions'],
  ]
  const scoreIds = []
  for (const [path, expectedBasis] of xmlFiles) {
    const buffer = fs.readFileSync(new URL(`../${path}`, import.meta.url))
    const name = path.split('/').pop()
    const upload = await call(`/music/scores?filename=${name}`, { method: 'POST', raw: buffer })
    log(`Importa ${name} (201)`, upload.status === 201, `${upload.json?.parsed?.measures} compassos`)
    log(`  tablatura classificada como ${expectedBasis}`, upload.json?.tab?.basis === expectedBasis, upload.json?.tab?.basis)
    if (upload.json?.score?.id) scoreIds.push(upload.json.score.id)
    const tab = await call(`/music/scores/${upload.json?.score?.id}/tab`)
    log('  tablatura devolvida com compassos e notas',
      tab.status === 200 && tab.json.tab.bars.length === 4
      && tab.json.tab.bars.every((b) => b.events.length > 0))
    const xml = await fetch(`${BASE}/api/music/scores/${upload.json.score.id}/xml`, { headers: { Cookie: cookie } })
    const text = await xml.text()
    log('  MusicXML servido para notação (OSMD)', xml.status === 200 && text.includes('<score-partwise'))
  }
  const badUpload = await call('/music/scores?filename=x.pdf', { method: 'POST', raw: Buffer.from('PDF falso') })
  log('Ficheiro que não é MusicXML é recusado (415)', badUpload.status === 415, badUpload.json?.error)

  const scores = await call('/music/scores')
  log('Lista de partituras do utilizador', scores.json.scores.length === 2,
    `${scores.json.scores.length} ficheiros`)
  log('Metadados dizem se havia tablatura no ficheiro',
    scores.json.scores.some((s) => s.has_tab === true) && scores.json.scores.some((s) => s.has_tab === false))

  // sem sessão não se vê nada (os ficheiros são do utilizador)
  const noSession = await fetch(`${BASE}/api/music/scores`)
  log('Sem sessão não há acesso às partituras (401)', noSession.status === 401)
  const noSessionXml = await fetch(`${BASE}/api/music/scores/${scoreIds[0]}/xml`)
  log('Sem sessão não há acesso ao MusicXML (401)', noSessionXml.status === 401)

  // -------------------------------------------------- definições de prática
  const settings = await call(`/music/practice-settings/song/${songId}`, {
    method: 'PUT',
    body: { bpm: 82, transpose: -2, tuning: 'dropD', capo: 1, loopSection: true, countInBars: 2, rhythmId: 'waltz-3' },
  })
  log('Definições de prática são guardadas', settings.status === 200 && settings.json.settings.bpm === 82
    && settings.json.settings.tuning === 'dropD' && settings.json.settings.loop_section === true)
  const loaded = await call(`/music/practice-settings/song/${songId}`)
  log('Definições voltam a ser lidas', loaded.json.settings?.bpm === 82)
  log('Ritmo inválido é recusado', (await call(`/music/practice-settings/song/${songId}`, {
    method: 'PUT', body: { rhythmId: 'inventado' },
  })).status === 400)

  // --------------------------------------------------- dados na base de dados
  const voicings = Number(psql("select count(*) from chord_voicings where valid"))
  log('Posições guardadas na base de dados', voicings > 600, `${voicings} posições válidas`)
  const rhythmsDb = Number(psql('select count(*) from rhythm_patterns'))
  log('Ritmos persistidos', rhythmsDb >= 6, `${rhythmsDb} padrões`)
  const patternsWithSource = Number(psql("select count(*) from rhythm_patterns where basis='suggestion' and origin is not null"))
  log('Todos os ritmos declaram a sua origem', patternsWithSource === rhythmsDb, `${patternsWithSource}/${rhythmsDb}`)

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length} passaram, ${failed.length} falharam`)
  if (failed.length) {
    console.log('Falhas:\n- ' + failed.map((f) => f.name).join('\n- '))
    process.exit(1)
  }
}

main().catch((err) => { console.error('Erro fatal:', err); process.exit(1) })

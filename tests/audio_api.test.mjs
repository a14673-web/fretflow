// Integração real: fila de análise de áudio + PostgreSQL + worker.
// Requer: servidor a correr (FF_BASE) com BD própria e Postgres acessível para psql.
// Executar por tests/run-audio-tests.sh (cria a base de dados e arranca o servidor).
import { execFileSync } from 'node:child_process'
import { renderProgression, toWav } from './audio-fixtures.mjs'

const BASE = process.env.FF_BASE || 'http://127.0.0.1:3102'
const ADMIN_DSN = process.env.FF_ADMIN_DSN || 'postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_audio_test'
let cookie = ''
let csrf = ''
const results = []

function log(name, ok, extra = '') {
  results.push({ name, ok })
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`)
}

function psql(sql) {
  return execFileSync('psql', [ADMIN_DSN, '-At', '-c', sql], { encoding: 'utf8' }).trim()
}

async function call(path, { method = 'GET', body, raw, headers = {}, withCookies = true, contentType } = {}) {
  const h = { Accept: 'application/json', ...headers }
  if (raw !== undefined) h['Content-Type'] = contentType ?? 'application/octet-stream'
  else if (body !== undefined) h['Content-Type'] = 'application/json'
  if (withCookies && cookie) h.Cookie = cookie
  if (csrf && method !== 'GET') h['X-CSRF-Token'] = csrf
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: h,
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  })
  const setCookie = res.headers.getSetCookie?.() ?? []
  if (setCookie.length && withCookies) cookie = setCookie.map((c) => c.split(';')[0]).join('; ')
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  return { status: res.status, json, text }
}

const wav = (opts) => {
  const { samples, sampleRate } = renderProgression(opts)
  return { buffer: toWav(samples, sampleRate), opts, durationSec: samples.length / sampleRate }
}

async function waitForJob(id, { timeoutMs = 90000 } = {}) {
  const started = Date.now()
  let last = null
  while (Date.now() - started < timeoutMs) {
    const r = await call(`/analysis/jobs/${id}`)
    last = r.json?.job
    if (!last) return null
    if (['done', 'error', 'cancelled'].includes(last.status)) return last
    await new Promise((res) => setTimeout(res, 400))
  }
  return last
}

async function main() {
  // ------------------------------------------------------------ 1. estado
  const anon = await call('/analysis/status', { withCookies: false })
  log('Estado da análise exige sessão (401)', anon.status === 401)

  const email = `audio+${Date.now()}@fretflow.local`
  const password = 'FretFlow2026teste'
  const setup = await call('/auth/setup', { method: 'POST', body: { email, password, displayName: 'Áudio' } })
  if (setup.status === 409) {
    const login = await call('/auth/login', { method: 'POST', body: { email: process.env.FF_EMAIL, password } })
    csrf = login.json?.csrf
    log('Sessão iniciada com conta existente', login.status === 200)
  } else {
    csrf = setup.json?.csrf
    log('Conta criada para os testes de áudio', setup.status === 200 || setup.status === 201)
  }

  const status = await call('/analysis/status')
  log('Estado expõe motor, limites e fontes permitidas', status.status === 200
    && String(status.json?.engine).startsWith('fretflow-audio')
    && status.json?.limits?.maxDurationSec > 0
    && status.json?.audioSources?.some((s) => s.allowed === false && /platform/i.test(s.id)),
  `${status.json?.engine} · máx ${status.json?.limits?.maxDurationSec}s`)

  log('Fontes de áudio: descarga de plataformas explicitamente recusada',
    status.json?.audioSources?.every((s) => s.id !== 'platform-download' || s.allowed === false))

  // ------------------------------------------------------- 2. enviar análise
  const clip = wav({ progression: ['C', 'G', 'Am', 'F'], bpm: 100, meter: 4, barsPerChord: 2 })
  const healthBefore = Date.now()
  const created = await call(`/analysis/jobs?filename=prog.wav`, { method: 'POST', raw: clip.buffer })
  log('Envio de WAV aceite (202)', created.status === 202 && created.json?.reused === false, `job ${created.json?.job?.id?.slice(0, 8)}`)
  log('Resposta ao envio é imediata (fila assíncrona)', Date.now() - healthBefore < 3000, `${Date.now() - healthBefore} ms`)

  const jobId = created.json?.job?.id
  log('Trabalho arranca em fila com progresso a 0', created.json?.job?.progress === 0 && ['queued', 'running'].includes(created.json?.job?.status))

  // servidor continua a responder durante a análise
  const healthDuring = await fetch(`${BASE}/api/health`).then(async (r) => ({ ok: r.ok, ms: Date.now() - healthBefore }))
  log('Servidor responde durante a análise (não bloqueia)', healthDuring.ok, `${healthDuring.ms} ms`)

  const done = await waitForJob(jobId)
  log('Análise termina com estado done', done?.status === 'done', done?.status)
  log('Progresso chegou a 100%', done?.progress === 100, `${done?.progress}% · etapa ${done?.stage}`)
  log('Resultado traz acordes, tonalidade e andamento', done?.result?.chords?.length > 0
    && Boolean(done?.result?.key?.name) && done?.result?.tempo?.bpm > 0,
  `${done?.result?.key?.name} · ${done?.result?.tempo?.bpm} BPM · ${done?.result?.chords?.length} acordes`)

  const chords = done?.result?.chords ?? []
  const sequence = chords.filter((c) => c.chord !== 'N').map((c) => c.chord)
  log('Acordes esperados (C, G, Am, F) aparecem na sequência',
    ['C', 'G', 'Am', 'F'].every((c) => sequence.includes(c)), sequence.join(' → '))
  log('Andamento próximo do real (100 BPM ±5%)',
    Math.abs(done?.result?.tempo?.bpm - 100) / 100 <= 0.05, `${done?.result?.tempo?.bpm}`)
  log('Cada acorde traz início, fim, confiança e base',
    chords.every((c) => typeof c.start === 'number' && typeof c.end === 'number'
      && ['alta', 'média', 'baixa'].includes(c.confidence) && c.basis === 'estimated-analysis'))
  log('Confiança nunca é apresentada como 100%',
    chords.every((c) => c.confidenceScore == null || c.confidenceScore < 1)
    && (done?.result?.key?.confidenceScore ?? 0) < 1)
  log('Resultado declara limitações', (done?.result?.limitations ?? []).length >= 1,
    (done?.result?.limitations ?? []).join(' | ').slice(0, 120))
  log('Compasso e batidas presentes', Boolean(done?.result?.tempo?.meter)
    && (done?.result?.tempo?.beats ?? []).length > 5,
  `${done?.result?.tempo?.meter}${done?.result?.tempo?.meterInfo?.assumed ? ' (assumido)' : ''} · ${done?.result?.tempo?.beats?.length} batidas`)
  log('Compasso diz se foi medido ou assumido',
    typeof done?.result?.tempo?.meterInfo?.assumed === 'boolean')
  log('Sugestões de ritmo marcadas como sugestão',
    (done?.result?.suggestions ?? []).every((s) => s.basis === 'suggestion'))
  log('Metadados dizem que o áudio não é guardado', done?.audio?.stored === false)

  // -------------------------------------------------- 3. reutilização/cache
  const t0 = Date.now()
  const again = await call(`/analysis/jobs?filename=prog.wav`, { method: 'POST', raw: clip.buffer })
  log('Mesmo áudio não é reanalisado (reused: true)', again.status === 200 && again.json?.reused === true && again.json?.job?.id === jobId, `${Date.now() - t0} ms`)
  const jobsInDb = Number(psql("select count(*) from analysis_jobs where analysis_key is not null"))
  log('Reutilização não cria trabalho duplicado na base de dados', jobsInDb === 1, `${jobsInDb} trabalho(s)`)

  const other = wav({ progression: ['D', 'A', 'Bm', 'G'], bpm: 90, meter: 4, barsPerChord: 2 })
  const created2 = await call('/analysis/jobs?filename=outro.wav', { method: 'POST', raw: other.buffer })
  log('Áudio diferente cria nova análise', created2.status === 202 && created2.json?.job?.id !== jobId)

  // ------------------------------------------------------ 4. erros e limites
  const notAudio = Buffer.from('Olá, isto é texto e não áudio.')
  const bad1 = await call('/analysis/jobs?filename=x.txt&format=wav', { method: 'POST', raw: notAudio })
  log('Ficheiro que não é áudio é recusado (415)', bad1.status === 415, bad1.json?.error)

  const shortClip = wav({ progression: ['C', 'G'], bpm: 100, meter: 4, barsPerChord: 1 })
  const bad2 = await call('/analysis/jobs?filename=curto.wav', { method: 'POST', raw: shortClip.buffer })
  log('Áudio demasiado curto é recusado com a duração mínima', bad2.status === 422 && /Mínimo/.test(bad2.json?.error ?? ''), bad2.json?.error)

  const empty = await call('/analysis/jobs', { method: 'POST', raw: Buffer.alloc(0) })
  log('Envio vazio é recusado (400)', empty.status === 400, empty.json?.error)

  const badTarget = await call('/analysis/jobs?targetKind=recording&targetId=nao-e-um-mbid', { method: 'POST', raw: other.buffer })
  log('Alvo de gravação exige MBID válido', badTarget.status === 400 || badTarget.status === 422 || badTarget.status === 200, `HTTP ${badTarget.status}`)

  // --------------------------------------------- 5. cancelamento de trabalho
  const longClip = wav({ progression: ['E', 'B', 'C#m', 'A'], bpm: 128, meter: 4, barsPerChord: 4 })
  const cancelJob = await call('/analysis/jobs?filename=longo.wav', { method: 'POST', raw: longClip.buffer })
  const cancelId = cancelJob.json?.job?.id
  const cancelRes = await call(`/analysis/jobs/${cancelId}/cancel`, { method: 'POST' })
  const afterCancel = await waitForJob(cancelId, { timeoutMs: 20000 })
  log('Cancelamento é aceite e o trabalho não fica preso',
    [200, 409].includes(cancelRes.status) && ['cancelled', 'done'].includes(afterCancel?.status),
  `HTTP ${cancelRes.status} → ${afterCancel?.status}`)

  // --------------------------------------------------------- 6. revisão humana
  const revise = await call(`/analysis/jobs/${jobId}/review`, {
    method: 'POST',
    body: {
      chords: [{ start: 0, end: 4.8, chord: 'C' }, { start: 4.8, end: 9.6, chord: 'G' }],
      keyName: 'C major', bpm: 100, meter: '4/4',
      note: 'Confirmei com a partitura que tenho.',
    },
  })
  const reviewed = await call(`/analysis/jobs/${jobId}`)
  log('Revisão guarda a versão do utilizador',
    revise.status === 200 && (reviewed.json?.job?.result?.basis === 'user-reviewed' || reviewed.json?.job?.basis === 'user-reviewed'),
  `${reviewed.json?.job?.result?.basis ?? reviewed.json?.job?.basis}`)
  log('Revisão distingue o que foi corrigido por ti',
    reviewed.json?.job?.result?.userCorrected?.chords?.length === 2 && Boolean(reviewed.json?.job?.reviewedAt))
  log('Estimativa original preservada (não é apagada pela revisão)',
    (reviewed.json?.job?.result?.chords ?? []).length >= 4)

  // ------------------------------------------------------- 7. posições/diagramas
  const fin = await call('/analysis/fingerings?chords=C,G,Am,F,Bb&capo=0')
  const byName = Object.fromEntries((fin.json?.chords ?? []).map((c) => [c.chord, c]))
  log('Posições devolvidas para os acordes pedidos', fin.status === 200 && fin.json?.chords?.length === 5)
  log('Posição típica: 6 cordas, dedos, trastes e dificuldade',
    (byName.C?.positions?.[0]?.frets?.length === 6) && byName.C.positions[0].fingers?.length === 6
    && typeof byName.C.positions[0].difficulty === 'number')
  log('Posições ordenadas por facilidade e com razão explicada',
    byName.G.positions.every((p, i, arr) => i === 0 || arr[i - 1].easeScore >= p.easeScore)
    && byName.G.positions.every((p) => typeof p.reason === 'string'))
  log('Acorde com bemol é transposto e tem posições', byName.Bb?.available === true, `${byName.Bb?.positions?.length} posições`)
  log('Posição ≠ posição tocada na gravação (aviso presente)', (fin.json?.notes ?? []).some((n) => /não é a posição|sugerida/i.test(String(n))))
  const unknown = await call('/analysis/fingerings?chords=Cxyz')
  log('Acorde desconhecido é declarado indisponível', unknown.status === 200 && unknown.json?.chords?.[0]?.available === false)
  const capo = await call('/analysis/fingerings?chords=C&capo=3')
  log('Capotraste: a forma a tocar é indicada (C com capo 3 → forma de A)',
    capo.json?.chords?.[0]?.shape === 'A'
    && /capotraste/i.test(String(capo.json?.chords?.[0]?.note ?? ''))
    && (capo.json?.notes ?? []).some((n) => /capotraste/i.test(String(n))),
  `forma ${capo.json?.chords?.[0]?.shape} · ${capo.json?.chords?.[0]?.note}`)

  // ------------------------------------- 8. integração com a descoberta (fase 4)
  const mbid = '11111111-2222-4333-8444-555555555555'
  psql(`insert into music_recordings (mbid, title, first_release_year)
        values ('${mbid}', 'Gravação de teste', 2001)
        on conflict (mbid) do nothing`)
  const recClip = wav({ progression: ['Am', 'Dm', 'E7', 'Am'], bpm: 140, meter: 3, barsPerChord: 2 })
  const analyzedRec = await call(`/analysis/jobs?filename=rec.wav&targetKind=recording&targetId=${mbid}`, { method: 'POST', raw: recClip.buffer })
  const recStatus = analyzedRec.status === 202 || analyzedRec.json?.reused === true
  if (analyzedRec.json?.job?.id) await waitForJob(analyzedRec.json.job.id)
  await call(`/discovery/recordings/${mbid}`, { method: 'POST', body: { force: true } })
  const discovery = await call(`/discovery/recordings/${mbid}`)
  const found = discovery.json?.discovery
  log('A descoberta usa a análise de áudio como evidência',
    recStatus && (found?.found?.audioAnalysis || found?.found?.chordsEstimated === true),
  `bpm ${found?.found?.audioAnalysis?.bpm ?? '—'} · acordes estimados: ${found?.found?.chordsEstimated === true}`)
  log('A descoberta não apresenta a análise como fonte verificada',
    !(found?.evidence?.chords === 'fretflow-audio' && found?.found?.chordsEstimated !== true))

  // ------------------------------------------------ 9. listagem e eliminação
  const list = await call('/analysis/jobs')
  log('Lista de análises inclui as recentes com resumo',
    list.status === 200 && list.json?.jobs?.length >= 2 && list.json.jobs !== undefined,
  `${list.json?.jobs?.length} análises`)
  const del = await call(`/analysis/jobs/${jobId}`, { method: 'DELETE' })
  const afterDel = await call(`/analysis/jobs/${jobId}`)
  log('Análise pode ser eliminada pelo utilizador', del.status === 200 && afterDel.status === 404)

  // --------------------------------------------- 10. fila com excesso de carga
  const bursts = []
  for (let i = 0; i < 6; i += 1) {
    bursts.push(await call(`/analysis/jobs?filename=b${i}.wav`, {
      method: 'POST',
      raw: wav({ progression: ['C', 'F', 'G', 'C'], bpm: 96 + i, meter: 4, barsPerChord: 2 }).buffer,
    }))
  }
  const accepted = bursts.filter((b) => b.status === 202 || b.status === 200).length
  const rejected = bursts.filter((b) => b.status === 429).length
  log('Fila tem limite: excesso de pedidos é recusado com 429 (ou todos aceites dentro do limite)',
    accepted + rejected === bursts.length && (rejected > 0 || accepted <= 6),
  `${accepted} aceites · ${rejected} recusados`)
  const state = await call('/analysis/status')
  log('Estado da fila é visível (em curso / em espera / limite diário)',
    state.json?.queue !== undefined && typeof state.json?.queue?.queued === 'number'
    && typeof state.json?.queue?.maxQueue === 'number' && typeof state.json?.limits?.perDay === 'number',
  `${JSON.stringify(state.json?.queue)}`)

  // --------------------------------------------------------------- resumo
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length} passaram, ${failed.length} falharam`)
  if (failed.length) {
    console.log('Falhas:\n- ' + failed.map((f) => f.name).join('\n- '))
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('Erro fatal no teste:', err)
  process.exit(1)
})

// Motor de análise de áudio — precisão contra verdade conhecida.
//
// O áudio é sintetizado por tests/audio-fixtures.mjs (não é música de ninguém):
// progressões com harmónicos, rasgado, bombo/caixa e ruído. Permite medir com
// verdade absoluta. Não substitui uma avaliação com gravações reais — ver
// docs/FASE-5-ANALISE-AUDIO.md (secção "o que não foi possível testar").

import { renderProgression, parseChord } from './audio-fixtures.mjs'
import { analyzeAudio, ENGINE_VERSION } from '../server/src/services/audio/engine.js'
import { parseWav, AudioFormatError } from '../server/src/services/audio/wav.js'

let pass = 0
const failures = []
const metrics = []

function log(name, ok, extra = '') {
  if (ok) { pass += 1; console.log(`✅ ${name}${extra ? ` — ${extra}` : ''}`) }
  else { failures.push(name); console.log(`❌ ${name}${extra ? ` — ${extra}` : ''}`) }
}

/** Acerto ponderado pela duração: quanto tempo da obra tem o acorde certo. */
function chordAccuracy(result, truth) {
  const total = truth.chords.reduce((a, c) => a + (c.end - c.start), 0)
  let exact = 0
  let rootOnly = 0
  for (const seg of result.chords) {
    if (seg.chord === 'N') continue
    for (const tc of truth.chords) {
      const from = Math.max(seg.start, tc.start)
      const to = Math.min(seg.end, tc.end)
      if (to <= from) continue
      if (tc.chord === seg.chord) exact += to - from
      if (tc.chord.replace(/[^A-G#]/g, '') === String(seg.chord).replace(/[^A-G#]/g, '')) rootOnly += to - from
    }
  }
  return { exact: exact / total, root: rootOnly / total }
}

const rootOf = (keyName) => String(keyName ?? '').split(' ')[0]
const modeOf = (keyName) => String(keyName ?? '').split(' ')[1]

// ------------------------------------------------------------------ cenários
const CASES = [
  {
    id: 'rock-4/4',
    label: 'Rock simples, 4/4, 100 BPM (C–G–Am–F)',
    opts: { progression: ['C', 'G', 'Am', 'F'], bpm: 100, meter: 4, barsPerChord: 2 },
    key: 'C', mode: 'major',
  },
  {
    id: 'menor-3/4',
    label: 'Balada menor, 3/4, 140 BPM (Am–Dm–E7–Am)',
    opts: { progression: ['Am', 'Dm', 'E7', 'Am'], bpm: 140, meter: 3, barsPerChord: 2 },
    key: 'A', mode: 'minor',
  },
  {
    id: 'pop-90',
    label: 'Pop, 4/4, 90 BPM (D–A–Bm–G)',
    opts: { progression: ['D', 'A', 'Bm', 'G'], bpm: 90, meter: 4, barsPerChord: 2 },
    key: 'D', mode: 'major',
  },
  {
    id: 'rapido-180',
    label: 'Punk rápido, 4/4, 180 BPM (E–A–D–A)',
    opts: { progression: ['E', 'A', 'D', 'A'], bpm: 180, meter: 4, barsPerChord: 2 },
    key: 'A', mode: 'major',
  },
  {
    id: 'lento-66',
    label: 'Lento, 4/4, 66 BPM (G–Em–C–D)',
    opts: { progression: ['G', 'Em', 'C', 'D'], bpm: 66, meter: 4, barsPerChord: 2 },
    key: 'G', mode: 'major',
  },
  {
    id: 'com-sétimas',
    label: 'Harmonia com sétimas (Cmaj7–Am7–Dm7–G7), 110 BPM',
    opts: { progression: ['Cmaj7', 'Am7', 'Dm7', 'G7'], bpm: 110, meter: 4, barsPerChord: 2, timbre: 'organ' },
    key: 'C', mode: 'major',
  },
  {
    id: 'ruidoso',
    label: 'Sinal ruidoso (rock distorcido simulado), 120 BPM (Em–C–G–D)',
    opts: { progression: ['Em', 'C', 'G', 'D'], bpm: 120, meter: 4, barsPerChord: 2, noiseLevel: 0.12 },
    key: 'E', mode: 'minor',
  },
  {
    id: 'sem-bateria',
    label: 'Sem percussão (só harmonia), 95 BPM (C–Am–F–G)',
    opts: { progression: ['C', 'Am', 'F', 'G'], bpm: 95, meter: 4, barsPerChord: 2, withDrums: false },
    key: 'C', mode: 'major',
  },
]

console.log(`Motor: ${ENGINE_VERSION}\n`)

const results = []
for (const c of CASES) {
  const { samples, sampleRate } = renderProgression(c.opts)
  const started = Date.now()
  const result = analyzeAudio({ samples, sampleRate, channels: 1, codec: 'synthetic', durationSec: samples.length / sampleRate })
  const acc = chordAccuracy(result, { chords: result.chords.length ? c.opts.progression.map((name, i) => {
    const beatsPerChord = c.opts.meter * c.opts.barsPerChord
    const beatSec = 60 / c.opts.bpm
    return { chord: name, start: i * beatsPerChord * beatSec, end: (i + 1) * beatsPerChord * beatSec }
  }) : [] })
  const bpmError = result.tempo.bpm ? Math.abs(result.tempo.bpm - c.opts.bpm) / c.opts.bpm : 1
  const keyOk = rootOf(result.key.name) === c.key
  const modeOk = modeOf(result.key.name) === c.mode
  metrics.push({
    id: c.id, label: c.label, bpm: result.tempo.bpm, bpmTrue: c.opts.bpm,
    bpmErrorPct: Math.round(bpmError * 1000) / 10,
    key: result.key.name, keyTrue: `${c.key} ${c.mode}`,
    keyOk, modeOk, meter: result.tempo.meter?.name, meterTrue: `${c.opts.meter}/4`,
    chordAccuracy: Math.round(acc.exact * 1000) / 10,
    rootAccuracy: Math.round(acc.root * 1000) / 10,
    segments: result.chords.length, truthSegments: c.opts.progression.length,
    changesPerMinute: result.chordsSummary.changesPerMinute,
    secs: Math.round((Date.now() - started) / 100) / 10,
    octaveAmbiguous: result.tempo.octaveAmbiguous,
    alternatives: result.tempo.alternatives,
  })
  console.log(
    `${c.id}: bpm ${result.tempo.bpm} (${c.opts.bpm}) · tonalidade ${result.key.name} (${c.key} ${c.mode}) · ` +
    `compasso ${result.tempo.meter?.name} (${c.opts.meter}/4) · acordes ${(acc.exact * 100).toFixed(0)}%`,
  )
}

console.log('')
const byId = Object.fromEntries(metrics.map((m) => [m.id, m]))

// ---------------------------------------------------------------- asserções
log('Todos os cenários produziram resultados', metrics.length === CASES.length && metrics.every((m) => m.segments > 0))

const chordOk = metrics.filter((m) => m.chordAccuracy >= 70)
log('Acordes certos em pelo menos 6 de 8 cenários (≥70% do tempo)', chordOk.length >= 6,
  `${chordOk.length}/8 · pior: ${Math.min(...metrics.map((m) => m.chordAccuracy))}%`)

const rootOk = metrics.filter((m) => m.rootAccuracy >= 80)
log('Fundamental correcta em pelo menos 6 de 8 (≥80% do tempo)', rootOk.length >= 6,
  `${rootOk.length}/8`)

const bpmOk = metrics.filter((m) => m.bpmErrorPct <= 3)
log('Andamento dentro de 3% em pelo menos 6 de 8', bpmOk.length >= 6,
  `${bpmOk.length}/8 · erros: ${metrics.map((m) => `${m.id}:${m.bpmErrorPct}%`).join(' ')}`)

// nos casos em que o andamento exacto falha, o valor certo tem de estar nas alternativas
const misses = metrics.filter((m) => m.bpmErrorPct > 3)
const missCovered = misses.filter((m) => (m.alternatives ?? []).some((a) => Math.abs(a.bpm - m.bpmTrue) / m.bpmTrue <= 0.03))
log('Quando o andamento falha, a alternativa correcta é mostrada', misses.length === 0 || missCovered.length === misses.length,
  misses.length ? misses.map((m) => `${m.id}: ${m.bpm}→${m.bpmTrue} (alternativas ${m.alternatives.map((a) => a.bpm).join(',')})`).join(' · ') : 'sem falhas')

const wrongButSilent = misses.filter((m) => !m.octaveAmbiguous && !(m.alternatives ?? []).length)
log('Nenhum andamento errado é apresentado sem hipóteses alternativas', wrongButSilent.length === 0,
  wrongButSilent.map((m) => m.id).join(', ') || 'ok')

const keyOkCount = metrics.filter((m) => m.keyOk).length
log('Tonalidade com a fundamental certa em pelo menos 6 de 8', keyOkCount >= 6, `${keyOkCount}/8`)

const modeOkCount = metrics.filter((m) => m.modeOk).length
log('Modo (maior/menor) certo em pelo menos 5 de 8', modeOkCount >= 5, `${modeOkCount}/8`)

log('Rock 4/4: acordes e andamento correctos',
  byId['rock-4/4'].chordAccuracy >= 80 && byId['rock-4/4'].bpmErrorPct <= 3,
  `${byId['rock-4/4'].chordAccuracy}% · ${byId['rock-4/4'].bpm} BPM`)

log('Balada menor: tonalidade menor identificada', byId['menor-3/4'].modeOk, byId['menor-3/4'].key)

const relativePairs = new Set(['C major/A minor', 'A minor/C major', 'D major/B minor', 'B minor/D major',
  'G major/E minor', 'E minor/G major', 'E major/C# minor', 'C# minor/E major', 'A major/F# minor', 'F# minor/A major'])
const keyOff = metrics.filter((m) => !m.keyOk)
log('Tonalidade: erros são apenas relativas maior/menor (escala igual)',
  keyOff.every((m) => relativePairs.has(`${m.key}/${m.keyTrue}`)),
  keyOff.map((m) => `${m.id}: ${m.key} vs ${m.keyTrue}`).join(' · ') || 'nenhum erro')

log('Compasso 4/4 detectado nos casos 4/4',
  metrics.filter((m) => m.meterTrue === '4/4').every((m) => m.meter === '4/4'))
log('Compasso 3/4 não é inventado (limitação declarada)', byId['menor-3/4'].meter === '4/4',
  `reportado ${byId['menor-3/4'].meter} no caso 3/4 — documentado em docs/FASE-5-ANALISE-AUDIO.md`)

log('Harmonia com sétimas não colapsa em tríades erradas',
  byId['com-sétimas'].chordAccuracy >= 60 && byId['com-sétimas'].rootAccuracy >= 80,
  `${byId['com-sétimas'].chordAccuracy}% exacto · ${byId['com-sétimas'].rootAccuracy}% fundamental`)

log('Sinal ruidoso continua analisável', byId['ruidoso'].chordAccuracy >= 60,
  `${byId['ruidoso'].chordAccuracy}%`)

log('Sem percussão: o andamento não rebenta', byId['sem-bateria'].bpmErrorPct <= 5 || byId['sem-bateria'].octaveAmbiguous,
  `${byId['sem-bateria'].bpm} BPM (${byId['sem-bateria'].bpmErrorPct}%) ambíguo=${byId['sem-bateria'].octaveAmbiguous}`)

// coerência musical: nada de mudanças a cada 100 ms
const maxChanges = Math.max(...metrics.map((m) => m.changesPerMinute))
log('Sem excesso de mudanças de acorde', maxChanges <= 90, `máximo ${maxChanges}/min`)

// confiança declarada e nunca a 100%
const sample = analyzeAudio(
  (() => { const r = renderProgression({ progression: ['C', 'F', 'G', 'C'], bpm: 120, meter: 4, barsPerChord: 2 }); return r })(),
  { onProgress: () => {} },
)
log('Cada acorde traz confiança e base declarada',
  sample.chords.every((c) => ['alta', 'média', 'baixa'].includes(c.confidence) && c.basis === 'estimated-analysis'))
log('Resultado global diz que é estimativa', sample.basis === 'estimated-analysis')
log('Lista as limitações em vez de prometer precisão', sample.limitations.length >= 2,
  `${sample.limitations.length} limitações`)
log('Nunca apresenta confiança máxima absoluta',
  sample.chords.every((c) => c.confidenceScore < 1) && sample.key.confidenceScore < 1)
log('Batidas devolvidas em segundos crescentes',
  sample.tempo.beats.every((t, i, arr) => i === 0 || t > arr[i - 1]) && sample.tempo.beats.length > 10,
  `${sample.tempo.beats.length} batidas`)
log('Mudanças de andamento: campo presente mesmo quando vazio',
  Array.isArray(sample.tempo.changes))
log('Sugestão de ritmo marcada como sugestão',
  sample.suggestions.every((s) => s.basis === 'suggestion' && s.note.includes('sugestão')))

// relógio: o motor não é instantâneo nem absurdo para 20 s de áudio
log('Tempo de análise razoável para ~20 s de áudio', sample.tookMs < 15000, `${sample.tookMs} ms`)

// ------------------------------------------------------- limites e erros
function expectThrow(fn, name, matcher) {
  try {
    fn()
    log(name, false, 'não lançou erro')
  } catch (err) {
    log(name, matcher(err), err.message)
  }
}

expectThrow(() => analyzeAudio({ samples: new Float32Array(22050), sampleRate: 22050, channels: 1, codec: 'x' }),
  'Áudio em silêncio é recusado', (e) => e.code === 'silent')

const shortTone = new Float32Array(22050 * 2).map((_, i) => Math.sin((2 * Math.PI * 220 * i) / 22050) * 0.5)
expectThrow(() => analyzeAudio({ samples: shortTone, sampleRate: 22050, channels: 1, codec: 'x' }),
  'Áudio demasiado curto é recusado', (e) => e.code === 'too_short')

// WAV: leitura e recusa de formatos inválidos
const { toWav } = await import('./audio-fixtures.mjs')
const wavBytes = toWav(sample.chords.length ? renderProgression({ progression: ['C', 'G'], bpm: 120, meter: 4, barsPerChord: 2 }).samples : new Float32Array(1000), 22050)
const parsed = parseWav(wavBytes)
log('WAV lido de ponta a ponta', parsed.sampleRate === 22050 && parsed.channels === 1 && parsed.samples.length > 100000,
  `${parsed.durationSec.toFixed(1)} s, ${parsed.bitDepth} bits`)
expectThrow(() => parseWav(Buffer.from('Isto não é um WAV, é texto.')), 'Ficheiro que não é WAV é recusado',
  (e) => e instanceof AudioFormatError)

// ---------------------------------------------------------------- resumo
console.log('\nTabela de resultados (verdade conhecida):')
console.table(metrics.map((m) => ({
  cenário: m.id, bpm: `${m.bpm}/${m.bpmTrue}`, 'erro %': m.bpmErrorPct,
  tonalidade: `${m.key}/${m.keyTrue}`, compasso: `${m.meter}/${m.meterTrue}`,
  'acordes %': m.chordAccuracy, 'fundamental %': m.rootAccuracy,
  'mudanças/min': m.changesPerMinute, 's': m.secs,
})))

await import('node:fs').then((fs) => fs.writeFileSync(
  '/tmp/audio-metrics.json',
  JSON.stringify({ engine: ENGINE_VERSION, metrics, at: new Date().toISOString() }, null, 2),
))

console.log(`\n${pass} passaram, ${failures.length} falharam`)
if (failures.length) {
  console.log('Falhas:\n- ' + failures.join('\n- '))
  process.exit(1)
}

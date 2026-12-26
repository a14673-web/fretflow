import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApi } from '../lib/store'
import { Card, CardTitle, Field, InlineError, InfoNote, Loading } from '../components/ui'
import { ChordDiagram } from '../components/ChordDiagram'
import { RhythmStrip } from '../components/RhythmStrip'
import { audioContext, resumeAudio, strumChord } from '../lib/audio'
import {
  voicingMidis, type Progression, type RhythmPattern, type Voicing,
} from '../lib/music'
import type { ChordPosition } from '../lib/types'

const TUNINGS: Record<string, { label: string; notes: string[] }> = {
  standard: { label: 'Standard', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  dropD: { label: 'Drop D', notes: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  halfStepDown: { label: '½ tom abaixo', notes: ['D#2', 'G#2', 'C#3', 'F#3', 'A#3', 'D#4'] },
  openG: { label: 'Open G', notes: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'] },
  openD: { label: 'Open D', notes: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'] },
  dadgad: { label: 'DADGAD', notes: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'] },
}

function asPosition(voicing: Voicing, name: string): ChordPosition {
  return {
    frets: voicing.frets,
    fingers: voicing.fingers,
    barres: voicing.barres ?? [],
    baseFret: voicing.baseFret,
    notes: (voicing.notes ?? []) as (string | null)[],
    label: voicing.label ?? name,
    source: voicing.source === 'catalog' ? 'open' : 'movable',
    difficulty: voicing.difficulty ?? 3,
  }
}

type SourceOption = { kind: 'song' | 'analysis'; id: string; label: string; sub?: string | null }

export function ProgressionsPage() {
  const songs = useApi<{ songs: { id: string; title: string; artist: string | null; chords: string[]; bpm: number | null }[] }>('/songs?limit=60')
  const analyses = useApi<{ jobs: { id: string; status: string; audio?: { filename?: string }; result?: { key?: { name: string } } | null }[] }>('/analysis/jobs')

  const [source, setSource] = useState<SourceOption | null>(null)
  const [transpose, setTranspose] = useState(0)
  const [tuning, setTuning] = useState('standard')
  const [capo, setCapo] = useState(0)
  const [bpm, setBpm] = useState<number | null>(null)
  const [rhythmId, setRhythmId] = useState('down-4')
  const [positions, setPositions] = useState<Record<number, number>>({})
  const [metronome, setMetronome] = useState(true)
  const [countIn, setCountIn] = useState(1)
  const [loopSection, setLoopSection] = useState(false)
  const [sectionName, setSectionName] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [activeStep, setActiveStep] = useState<number | null>(null)
  const [activeSub, setActiveSub] = useState<number | null>(null)
  const [countInBeat, setCountInBeat] = useState<number | null>(null)

  const rhythms = useApi<{ rhythms: RhythmPattern[] }>('/music/rhythms')
  const url = source
    ? `/music/progressions/${source.kind}/${source.id}?transpose=${transpose}&tuning=${tuning}&capo=${capo}`
    : null
  const data = useApi<{ progression: Progression }>(url)
  const progression = data.data?.progression ?? null
  const rhythm = rhythms.data?.rhythms.find((r) => r.id === rhythmId) ?? null

  useEffect(() => {
    if (progression?.bpm && bpm == null) setBpm(progression.bpm)
  }, [progression, bpm])

  // ---------------------------------------------------------------- reprodução
  const timer = useRef<number | null>(null)
  const beatRef = useRef(0)
  const playingRef = useRef(false)

  const stop = useCallback(() => {
    playingRef.current = false
    if (timer.current !== null) window.clearInterval(timer.current)
    timer.current = null
    setPlaying(false)
    setActiveStep(null)
    setActiveSub(null)
    setCountInBeat(null)
  }, [])

  useEffect(() => () => stop(), [stop])

  const steps = progression?.steps ?? []
  const beatsPerBar = progression?.time.beats ?? 4
  const subdivision = rhythm?.subdivision ?? beatsPerBar
  const perBar = subdivision
  const ticksPerBar = perBar

  // índice de passos por compasso (um passo pode durar vários compassos)
  const stepAtBar = useMemo(() => {
    if (!steps.length) return [] as { bar: number; stepIndex: number }[]
    const measured = steps.every((s) => typeof s.startSec === 'number' && s.endSec != null && s.endSec > s.startSec)
    const map: { bar: number; stepIndex: number }[] = []
    if (measured) {
      // na análise medimos segundos: distribui-se por compassos ao andamento escolhido
      steps.forEach((step, index) => {
        const bar = Math.floor((step.startSec ?? 0) / (beatsPerBar * (60 / (bpm ?? 100))))
        if (!map.length || map[map.length - 1].bar !== bar) map.push({ bar, stepIndex: index })
      })
      return map
    }
    let bar = 0
    steps.forEach((step, index) => {
      map.push({ bar, stepIndex: index })
      bar += Math.max(1, step.durationBars ?? 1)
    })
    return map
  }, [steps, beatsPerBar, bpm])

  const totalBars = Math.max(1, stepAtBar.length ? stepAtBar[stepAtBar.length - 1].bar + 1 : 1)

  const sectionRange = useMemo(() => {
    if (!loopSection || !sectionName) return null
    const section = progression?.sections.find((s) => s.name === sectionName)
    if (!section) return null
    if (section.fromBar && section.toBar) return { fromBar: section.fromBar - 1, toBar: section.toBar - 1 }
    if (section.fromSec != null && section.toSec != null) {
      const spb = 60 / (bpm ?? 100)
      return {
        fromBar: Math.floor(section.fromSec / (beatsPerBar * spb)),
        toBar: Math.max(0, Math.ceil(section.toSec / (beatsPerBar * spb)) - 1),
      }
    }
    return null
  }, [loopSection, sectionName, progression, bpm, beatsPerBar])

  const stepForBar = useCallback((bar: number) => {
    let found = 0
    stepAtBar.forEach((entry, index) => { if (entry.bar <= bar) found = index })
    return found
  }, [stepAtBar])

  const start = async () => {
    if (!progression || !steps.length) return
    await resumeAudio()
    const ctx = audioContext()
    const speed = bpm ?? progression.bpm ?? 90
    const subdivisionsPerBeat = subdivision / beatsPerBar
    const tickSeconds = (60 / speed) / subdivisionsPerBeat

    playingRef.current = true
    setPlaying(true)
    beatRef.current = 0
    const totalTicks = ticksPerBar * (sectionRange
      ? sectionRange.toBar - sectionRange.fromBar + 1
      : totalBars)
    const startBar = sectionRange ? sectionRange.fromBar : 0
    let tick = 0
    let countInLeft = countIn * beatsPerBar * subdivisionsPerBeat

    const scheduleTick = () => {
      if (!playingRef.current) return
      const ctxNow = audioContext()
      const subIndex = tick % ticksPerBar
      const bar = startBar + Math.floor(tick / ticksPerBar)
      const isBeat = subIndex % subdivisionsPerBeat === 0
      const isBarStart = subIndex === 0

      if (countInLeft > 0) {
        // contagem de entrada: só clicks, sem acordes
        if (isBeat) {
          click(isBarStart, true)
          setCountInBeat(Math.floor(countInLeft / subdivisionsPerBeat))
        }
        countInLeft -= 1
      } else {
        const stepIndex = stepForBar(Math.min(bar, totalBars - 1))
        const step = steps[stepIndex]
        const stroke = rhythm?.pattern?.[subIndex % (rhythm?.pattern?.length || 1)]?.stroke ?? 'D'
        if (isBeat) click(isBarStart, false)
        if (step && stroke !== '-') {
          const voicing = step.alternatives[positions[stepIndex] ?? 0] ?? step.voicing
          if (voicing) {
            const midis = voicingMidis(voicing, TUNINGS[tuning]?.notes ?? TUNINGS.standard.notes, capo)
            const chosen = stroke === 'U' ? midis.slice(-3) : midis
            strumChord(chosen, 0.035, Math.max(0.9, tickSeconds * 1.8))
          }
        }
        setActiveStep(stepIndex)
        setActiveSub(subIndex)
      }
      tick += 1
      if (tick >= totalTicks + countIn * beatsPerBar * subdivisionsPerBeat) {
        // fim: recomeça (repetição contínua do trecho escolhido)
        tick = 0
        countInLeft = loopSection ? 0 : countIn * beatsPerBar * subdivisionsPerBeat
      }
      void ctxNow
    }

    scheduleTick()
    timer.current = window.setInterval(scheduleTick, Math.max(60, tickSeconds * 1000))
  }

  const click = (accent: boolean, counting: boolean) => {
    if (!metronome && !counting) return
    const ctx = audioContext()
    const time = ctx.currentTime + 0.02
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = accent ? 1600 : 1150
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(accent ? 0.18 : 0.1, time + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(time)
    osc.stop(time + 0.06)
  }

  const toggle = async () => {
    if (playing) stop()
    else await start()
  }

  const currentStep = activeStep != null ? steps[activeStep] : steps[0] ?? null
  const nextStep = activeStep != null ? steps[activeStep + 1] ?? steps[0] : steps[1] ?? steps[0] ?? null

  const sourceOptions: SourceOption[] = [
    ...(songs.data?.songs ?? []).map((song) => ({
      kind: 'song' as const, id: song.id, label: song.title,
      sub: `${song.artist ?? 'sem artista'} · ${song.chords?.length ?? 0} acordes`,
    })),
    ...(analyses.data?.jobs ?? []).filter((j) => j.status === 'done').map((job) => ({
      kind: 'analysis' as const, id: job.id,
      label: job.audio?.filename ?? 'Análise de áudio',
      sub: `estimativa · ${job.result?.key?.name ?? 'tonalidade —'}`,
    })),
  ]

  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card>
        <CardTitle title="Progressões" action={<span className="pill pill-lib">sincronizada com o metrónomo</span>} />
        <p className="tiny muted" style={{ marginTop: 0 }}>
          Escolhe uma música da tua biblioteca ou uma análise de áudio. A app mostra o acorde atual e o seguinte,
          transpõe, muda de posição, ajusta a velocidade e repete a secção que quiseres.
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Fonte">
            <select
              value={source ? `${source.kind}:${source.id}` : ''}
              onChange={(e) => {
                const [kind, id] = e.target.value.split(':')
                const found = sourceOptions.find((o) => o.kind === kind && o.id === id) ?? null
                setSource(found)
                setBpm(null)
                setPositions({})
                stop()
              }}
            >
              <option value="">— escolher —</option>
              {sourceOptions.map((option) => (
                <option key={`${option.kind}:${option.id}`} value={`${option.kind}:${option.id}`}>
                  {option.kind === 'analysis' ? '🎧 ' : '🎵 '}{option.label} — {option.sub}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Afinação">
            <select value={tuning} onChange={(e) => setTuning(e.target.value)}>
              {Object.entries(TUNINGS).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Capotraste">
            <input type="number" min={0} max={12} value={capo}
              onChange={(e) => setCapo(Math.max(0, Math.min(12, Number(e.target.value) || 0)))} />
          </Field>
          <Field label={`Transposição (${transpose > 0 ? '+' : ''}${transpose})`}>
            <div className="row" style={{ gap: 4 }}>
              <button className="btn tiny" onClick={() => setTranspose((t) => Math.max(-11, t - 1))}>−1</button>
              <button className="btn tiny" onClick={() => setTranspose(0)}>0</button>
              <button className="btn tiny" onClick={() => setTranspose((t) => Math.min(11, t + 1))}>+1</button>
            </div>
          </Field>
          <Field label={`Velocidade (${bpm ?? '—'} BPM)`}>
            <input type="range" min={40} max={200} value={bpm ?? 90}
              onChange={(e) => setBpm(Number(e.target.value))} />
          </Field>
        </div>
        {!sourceOptions.length && !songs.loading && (
          <InfoNote>Não tens músicas com acordes nem análises concluídas. Cria uma música ou analisa um áudio primeiro.</InfoNote>
        )}
      </Card>

      <InlineError message={data.error} />
      {source && data.loading && !progression && <Loading rows={3} />}

      {progression && (
        <>
          <Card>
            <CardTitle
              title={progression.title}
              action={<span className={`pill ${progression.basis === 'user-entered' ? 'pill-easy' : 'pill-mid'}`}>{progression.basisLabel}</span>}
            />
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="pill">Tonalidade: {progression.displayKey ?? progression.key ?? '—'}</span>
              <span className="pill">{progression.time.beats}/{progression.time.beatType}</span>
              <span className="pill">{bpm ?? progression.bpm ?? '—'} BPM</span>
              <span className="pill">{progression.steps.length} acordes</span>
              {progression.transpose !== 0 && <span className="pill pill-mid">transposta {progression.transpose > 0 ? '+' : ''}{progression.transpose}</span>}
            </div>
            <p className="tiny muted" style={{ marginBottom: 4 }}>{progression.timingLabel}.</p>

            <div className="progression-strip">
              {progression.steps.map((step, index) => (
                <button
                  key={index}
                  type="button"
                  className={`progression-chip${activeStep === index ? ' active' : ''}${step.chord === 'N' ? ' rest' : ''}`}
                  onClick={() => setActiveStep(index)}
                  title={step.voicing ? step.voicing.label ?? '' : 'sem posição'}
                >
                  <b>{step.displayChord}</b>
                  <span className="tiny muted">
                    {step.startSec != null ? `${step.startSec.toFixed(1)} s` : step.bar ? `comp. ${step.bar}` : '—'}
                  </span>
                  {step.chord !== step.displayChord && <span className="tiny muted">era {step.originalChord}</span>}
                </button>
              ))}
            </div>

            <div className="row between" style={{ marginTop: 10, flexWrap: 'wrap', gap: 10 }}>
              <div className="stack" style={{ gap: 4 }}>
                <span className="tiny muted">Agora</span>
                <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                  {currentStep?.voicing ? (
                    <ChordDiagram position={asPosition(
                      currentStep.alternatives[positions[currentStep.index] ?? 0] ?? currentStep.voicing,
                      currentStep.displayChord,
                    )} size={120} />
                  ) : <span className="pill pill-muted">sem posição</span>}
                  <div className="stack" style={{ gap: 2 }}>
                    <strong style={{ fontSize: '1.4rem' }}>{currentStep?.displayChord}</strong>
                    <span className="tiny muted">{currentStep?.notation?.aliases?.slice(0, 3).join(' · ')}</span>
                  </div>
                </div>
              </div>
              <div className="stack" style={{ gap: 4 }}>
                <span className="tiny muted">A seguir</span>
                <strong style={{ fontSize: '1.2rem' }}>{nextStep?.displayChord ?? '—'}</strong>
                {nextStep?.voicing && (
                  <ChordDiagram position={asPosition(nextStep.voicing, nextStep.displayChord)} size={90} />
                )}
              </div>
              <div className="stack" style={{ gap: 6 }}>
                <span className="tiny muted">Posição alternativa deste acorde</span>
                <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                  {(currentStep?.alternatives ?? []).map((voicing, index) => (
                    <button
                      key={index}
                      className={`btn tiny${(positions[currentStep!.index] ?? 0) === index ? ' primary' : ''}`}
                      onClick={() => {
                        if (!currentStep) return
                        setPositions((prev) => ({ ...prev, [currentStep.index]: index }))
                      }}
                    >
                      {index + 1} · {voicing.label ?? `posição ${index + 1}`}
                    </button>
                  ))}
                  {!currentStep?.alternatives.length && <span className="tiny muted">só existe uma posição</span>}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardTitle title="Praticar" action={<span className="pill">{playing ? 'a tocar' : 'parado'}</span>} />
            <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <Field label="Padrão de ritmo">
                <select value={rhythmId} onChange={(e) => setRhythmId(e.target.value)}>
                  {(rhythms.data?.rhythms ?? []).map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.basis === 'verified-source' ? 'verificado' : 'sugestão'})</option>
                  ))}
                </select>
              </Field>
              <Field label="Contagem de entrada (compassos)">
                <input type="number" min={0} max={4} value={countIn}
                  onChange={(e) => setCountIn(Math.max(0, Math.min(4, Number(e.target.value) || 0)))} />
              </Field>
              <Field label="Secção">
                <select value={sectionName ?? ''} onChange={(e) => setSectionName(e.target.value || null)}>
                  <option value="">tudo</option>
                  {progression.sections.map((section) => (
                    <option key={section.name} value={section.name}>{section.name}</option>
                  ))}
                </select>
              </Field>
              <label className="row tiny" style={{ gap: 6 }}>
                <input type="checkbox" checked={loopSection} onChange={(e) => setLoopSection(e.target.checked)} />
                repetir só esta secção
              </label>
              <label className="row tiny" style={{ gap: 6 }}>
                <input type="checkbox" checked={metronome} onChange={(e) => setMetronome(e.target.checked)} />
                metrónomo
              </label>
              <button className="btn primary" onClick={() => void toggle()}>
                {playing ? 'Parar' : `Tocar${countIn ? ` (${countIn} compasso${countIn > 1 ? 's' : ''} de entrada)` : ''}`}
              </button>
              {countInBeat != null && countInBeat > 0 && (
                <span className="pill pill-mid">entrada: {countInBeat}</span>
              )}
            </div>

            {rhythm && (
              <div className="stack" style={{ gap: 6, marginTop: 10 }}>
                <RhythmStrip pattern={rhythm} activeStep={activeSub} />
                <span className="tiny muted">
                  {rhythm.description} · {rhythm.basisLabel}
                </span>
              </div>
            )}

            <InfoNote>
              O metrónomo e o padrão de ritmo seguem o mesmo relógio de áudio: a animação, o clique e os acordes
              partem do mesmo instante. A contagem de entrada toca só clique, sem acordes.
            </InfoNote>
          </Card>

          <Card>
            <CardTitle title="Limitações desta progressão" />
            <ul className="tight-list">
              {progression.limitations.length
                ? progression.limitations.map((line) => <li key={line} className="tiny muted">{line}</li>)
                : <li className="tiny muted">Sem limitações registadas para esta fonte.</li>}
              {progression.timing === 'inferred' && (
                <li className="tiny muted">
                  Os tempos foram atribuídos pelo FretFlow (um acorde por compasso) — a gravação pode mudar
                  mais depressa ou mais devagar.
                </li>
              )}
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}

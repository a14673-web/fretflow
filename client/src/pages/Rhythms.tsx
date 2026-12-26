import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApi } from '../lib/store'
import { Loading, InlineError, Card, CardTitle, InfoNote } from '../components/ui'
import { RhythmStrip } from '../components/discovery'
import { audioContext, resumeAudio } from '../lib/audio'

type Rhythm = { id: string; name: string; kind: string; time: string; bpm: number; pattern: string[][]; accents: boolean[]; about: string }

/**
 * Reprodução do padrão: usa ruído filtrado (chicote) para "down"/"up" e um
 * ataque mais seco e abafado para "mute". A animação segue o áudio por relógio
 * de alta precisão (performance.now), não por setTimeout acumulado.
 */
function useRhythmPlayer(rhythm: Rhythm | null, bpm: number) {
  const [playing, setPlaying] = useState(false)
  const [step, setStep] = useState(-1)
  const stateRef = useRef({ timer: 0 as number | false, startTime: 0, stepIndex: 0 })

  const stop = () => {
    if (stateRef.current.timer) { window.clearInterval(stateRef.current.timer as number); stateRef.current.timer = 0 }
    setPlaying(false)
    setStep(-1)
  }

  useEffect(() => () => stop(), [])

  const playStep = (dir: string, when: number, accent: boolean) => {
    const ctx = audioContext()
    const dur = 0.09
    const bufferSize = Math.floor(ctx.sampleRate * dur)
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize)
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = dir === 'mute' ? 420 : dir === 'up' ? 2100 : 2600
    filter.Q.value = dir === 'mute' ? 0.7 : 1.4
    const gain = ctx.createGain()
    gain.gain.value = dir === 'mute' ? 0.10 : accent ? 0.30 : 0.18
    src.connect(filter).connect(gain).connect(ctx.destination)
    src.start(when)
  }

  const start = async () => {
    if (!rhythm) return
    await resumeAudio()
    const beatMs = 60000 / Math.max(40, Math.min(240, bpm))
    let index = 0
    stateRef.current.stepIndex = 0
    stateRef.current.startTime = performance.now()
    setPlaying(true)

    const tick = () => {
      const current = index % rhythm.pattern.length
      const dir = String(rhythm.pattern[current][0])
      const len = Number(rhythm.pattern[current][1]) || 1
      const accent = rhythm.accents?.[current] ?? false
      playStep(dir, audioContext().currentTime + 0.02, accent)
      setStep(current)
      index += 1
      const wait = beatMs * len
      stateRef.current.timer = window.setTimeout(() => { if (stateRef.current.timer) tick() }, wait) as unknown as number
    }
    tick()
  }

  const toggle = () => { playing ? stop() : void start() }
  return { playing, step, toggle, stop }
}

export function RhythmsPage() {
  const [params, setParams] = useSearchParams()
  const { data, loading, error } = useApi<{ rhythms: Rhythm[] }>('/discover/rhythms')
  const [selectedId, setSelectedId] = useState<string | null>(params.get('p'))
  const [bpm, setBpm] = useState(90)

  const rhythms = data?.rhythms ?? []
  const selected = useMemo(
    () => rhythms.find((r) => r.id === (selectedId ?? rhythms[0]?.id)) ?? null,
    [rhythms, selectedId],
  )

  useEffect(() => {
    if (selected && !params.get('p')) setParams({ p: selected.id }, { replace: true })
    if (selected) setBpm(selected.bpm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id])

  const { playing, step, toggle, stop } = useRhythmPlayer(selected, bpm)

  useEffect(() => { stop() }, [selected?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <Loading rows={3} />
  if (error) return <InlineError message={error} />

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>Ritmos e dedilhados</h1>
          <p className="sub">Padrões com setas, reprodução e andamento ajustável. ↓ descer · ↑ subir · X abafado.</p>
        </div>
      </div>

      <div className="tabs-row">
        {rhythms.map((r) => (
          <button
            key={r.id}
            className={`tab-chip ${selected?.id === r.id ? 'active' : ''}`}
            onClick={() => { setSelectedId(r.id); setParams({ p: r.id }, { replace: true }) }}
          >
            {r.name}
          </button>
        ))}
      </div>

      {selected && (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(300px, 1.4fr) minmax(260px, 1fr)' }}>
          <Card>
            <CardTitle
              title={selected.name}
              action={<span className="pill">{selected.time}</span>}
            />
            <RhythmStrip pattern={selected.pattern} accents={selected.accents} active={playing ? step : -1} large />
            <div className="row" style={{ gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
              <button className="btn primary" onClick={toggle}>{playing ? 'Parar' : 'Ouvir padrão'}</button>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <span className="tiny muted">{bpm} BPM</span>
                <input
                  type="range" min={40} max={200} value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  style={{ width: 160 }}
                />
              </div>
            </div>
            <p className="muted" style={{ fontSize: '0.88rem', marginTop: 14 }}>{selected.about}</p>
          </Card>

          <Card>
            <CardTitle title="Como praticar" />
            <ol className="muted" style={{ fontSize: '0.88rem', paddingLeft: 18, margin: 0, lineHeight: 1.6 }}>
              <li>Segura um acorde que já toques bem (ex.: Am ou E).</li>
              <li>Começa a 60 BPM e sobe só quando o padrão sair sem hesitar.</li>
              <li>Marca os tempos acentuados com mais força de pulso.</li>
              <li>Depois junta a mudança de acorde no tempo 1.</li>
            </ol>
            <InfoNote>
              Os padrões são convenções de ensino (não são a batida oficial de nenhuma gravação).
              Nas páginas das músicas só mostramos uma batida quando está confirmada.
            </InfoNote>
          </Card>
        </div>
      )}
    </div>
  )
}

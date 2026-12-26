import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { post } from '../lib/api'
import { Card, CardTitle, Field, InfoNote } from '../components/ui'
import { Icon } from '../components/Icons'
import { Tuner } from '../components/Tuner'
import { Metronome } from '../components/Metronome'
import { Fretboard, type FretMark } from '../components/Fretboard'
import { audioContext, pluck, resumeAudio } from '../lib/audio'
import { SCALES, noteIndex, noteToMidi, scaleNotes, midiToFreq } from '@shared/music.mjs'
import { formatClock } from '../lib/format'
import type { Song } from '../lib/types'

const TABS = [
  { id: 'tuner', label: 'Afinador' },
  { id: 'metronome', label: 'Metrónomo' },
  { id: 'timer', label: 'Temporizador' },
  { id: 'play', label: 'Reprodução' },
] as const

export function ToolsPage() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<string>(params.get('tab') ?? 'tuner')
  const { defaultInstrument, toast } = useApp()

  const setTabWithParam = (id: string) => {
    setTab(id)
    setParams({ tab: id }, { replace: true })
  }

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Ferramentas</h1>
          <p>Afinador por microfone, metrónomo, temporizador de estudo e reprodução de notas, acordes e escalas.</p>
        </div>
      </div>

      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTabWithParam(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'tuner' && (
        <Tuner
          tuning={defaultInstrument?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']}
          onConsent={(granted) => {
            if (granted) toast('Microfone autorizado. A análise é local — nada é gravado.', 'info')
          }}
        />
      )}

      {tab === 'metronome' && <Metronome />}

      {tab === 'timer' && <PracticeTimer />}

      {tab === 'play' && <PlaybackTool />}
    </div>
  )
}

function PracticeTimer() {
  const { toast, profile } = useApp()
  const songs = useApi<{ songs: Song[] }>('/songs?limit=200')
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [focus, setFocus] = useState('')
  const [songId, setSongId] = useState('')
  const [target, setTarget] = useState(profile?.daily_goal_minutes ?? 20)
  const [busy, setBusy] = useState(false)
  const interval = useRef<number | null>(null)

  useEffect(() => {
    if (running) {
      interval.current = window.setInterval(() => setSeconds((s) => s + 1), 1000)
      return () => { if (interval.current) window.clearInterval(interval.current) }
    }
    return undefined
  }, [running])

  useEffect(() => () => { if (interval.current) window.clearInterval(interval.current) }, [])

  const save = async () => {
    if (seconds < 10) { toast('Sessão demasiado curta (mínimo 10 s).', 'error'); return }
    setBusy(true)
    try {
      await post('/practice/sessions', {
        durationSeconds: seconds,
        focus: focus || 'Sessão de estudo',
        songIds: songId ? [songId] : [],
      })
      setSeconds(0)
      setRunning(false)
      toast('Sessão guardada na base de dados.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const pct = Math.min(100, Math.round((seconds / (target * 60)) * 100))

  return (
    <div className="grid two">
      <Card>
        <CardTitle title="Temporizador de estudo" action={<span className="chip">{target} min alvo</span>} />
        <div className="center stack" style={{ gap: 14 }}>
          <div style={{ fontSize: '3.2rem', fontWeight: 700, letterSpacing: '-0.05em' }}>{formatClock(seconds)}</div>
          <div className="bar-wrap" style={{ width: '100%' }}>
            <div className="bar-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
            <button className={`btn ${running ? '' : 'primary'}`} onClick={() => setRunning((r) => !r)}>
              <Icon name={running ? 'pause' : 'play'} size={15} /> {running ? 'Pausar' : seconds ? 'Continuar' : 'Iniciar'}
            </button>
            <button className="btn" onClick={() => { setSeconds(0); setRunning(false) }}>Reiniciar</button>
            <button className="btn primary" onClick={() => void save()} disabled={busy || seconds < 10}>
              <Icon name="save" size={15} /> Registar
            </button>
          </div>
        </div>
        <div className="divider" />
        <Field label="Foco">
          <input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Ex.: pestanas na 3ª casa" />
        </Field>
        <Field label="Música">
          <select className="select" value={songId} onChange={(e) => setSongId(e.target.value)}>
            <option value="">Sem música</option>
            {songs.data?.songs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </Field>
        <Field label="Objetivo (minutos)">
          <input className="input" type="number" min={5} max={240} value={target} onChange={(e) => setTarget(Number(e.target.value) || 20)} />
        </Field>
        <InfoNote>
          Alterações e sessões exigem ligação ao servidor. Se a ligação falhar, a sessão não é registada e o erro é
          mostrado — nunca é apresentada como guardada.
        </InfoNote>
      </Card>

      <Card>
        <CardTitle title="Rotina sugerida" />
        <ol style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.8 }} className="muted-2">
          <li>2 min — aquecimento cromático lento</li>
          <li>8 min — técnica difícil (metrónomo lento)</li>
          <li>10 min — secção da música em aprendizagem</li>
          <li>5 min — revisão de músicas dominadas</li>
          <li>5 min — improvisação livre</li>
        </ol>
        <div className="divider" />
        <div className="row between">
          <span className="tiny muted">Objetivo diário</span>
          <strong>{profile?.daily_goal_minutes ?? 20} min</strong>
        </div>
      </Card>
    </div>
  )
}

function PlaybackTool() {
  const { defaultInstrument } = useApp()
  const tuning = defaultInstrument?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  const fretCount = Math.min(defaultInstrument?.fret_count ?? 12, 15)
  const [root, setRoot] = useState('C')
  const [scaleId, setScaleId] = useState('major')
  const [showScale, setShowScale] = useState(true)

  const notes = useMemo(() => {
    try { return scaleNotes(noteIndex(root), scaleId) } catch { return [] }
  }, [root, scaleId])

  const marks: FretMark[] = useMemo(() => {
    if (!showScale) return []
    const out: FretMark[] = []
    const rootPc = noteIndex(root)
    tuning.forEach((open, idx) => {
      const string = tuning.length - idx
      for (let fret = 0; fret <= fretCount; fret++) {
        const midi = noteToMidi(open) + fret
        const pc = ((midi % 12) + 12) % 12
        const name = notes.find((n) => noteIndex(n) === pc)
        if (!name) continue
        out.push({ string, fret, label: name, tone: pc === rootPc ? 'root' : 'scale' })
      }
    })
    return out
  }, [tuning, fretCount, notes, root, showScale])

  const playScale = async () => {
    await resumeAudio()
    const base = 440
    const rootPc = noteIndex(root)
    // constrói a escala a partir da oitava 3, subindo
    let octave = 3
    let lastMidi = -1
    const midis: number[] = []
    for (const pc of SCALES[scaleId].intervals) {
      const targetPc = (rootPc + pc) % 12
      const midi = 12 * (octave + 1) + targetPc
      const adjusted = midi < lastMidi ? midi + 12 : midi
      midis.push(adjusted)
      lastMidi = adjusted
    }
    midis.push(midis[0] + 12)
    const step = 0.28
    midis.forEach((m, i) => pluck(m, i * step, 1.1))
    void base
  }

  const playNoteAt = async (string: number, fret: number) => {
    await resumeAudio()
    const idx = tuning.length - string
    const midi = noteToMidi(tuning[idx]) + fret
    pluck(midi, 0, 1.6)
  }

  return (
    <div className="stack">
      <Card>
        <div className="row between" style={{ marginBottom: 12 }}>
          <div className="row" style={{ gap: 8 }}>
            <select className="select" style={{ width: 'auto' }} value={root} onChange={(e) => setRoot(e.target.value)}>
              {['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select className="select" style={{ width: 'auto' }} value={scaleId} onChange={(e) => setScaleId(e.target.value)}>
              {Object.entries(SCALES).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}
            </select>
            <label className="checkbox">
              <input type="checkbox" checked={showScale} onChange={(e) => setShowScale(e.target.checked)} />
              Mostrar escala
            </label>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn primary sm" onClick={() => void playScale()}><Icon name="play" size={13} /> Tocar escala</button>
            <button className="btn sm" onClick={async () => {
              await resumeAudio()
              const ctx = audioContext()
              const osc = ctx.createOscillator()
              const g = ctx.createGain()
              osc.frequency.value = midiToFreq(440)
              g.gain.setValueAtTime(0.0001, ctx.currentTime)
              g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.01)
              g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2)
              osc.connect(g); g.connect(ctx.destination)
              osc.start(); osc.stop(ctx.currentTime + 1.3)
            }}>Lá 440 Hz</button>
          </div>
        </div>
        <Fretboard
          tuning={tuning} fretCount={fretCount} marks={marks} height={220} showNoteNames
          onFretClick={({ string, fret }) => void playNoteAt(string, fret)}
        />
        <div className="tiny muted" style={{ marginTop: 8 }}>
          {notes.join(' · ')} — clica numa casa para ouvires a nota.
        </div>
      </Card>
    </div>
  )
}

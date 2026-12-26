import { useEffect, useRef, useState } from 'react'
import { Metronome as MetronomeEngine, resumeAudio } from '../lib/audio'
import { Card, CardTitle, Field, InfoNote } from './ui'
import { Icon } from './Icons'
import { useApp } from '../lib/store'

export function Metronome({ initialBpm = 90, onSessionLogged }: { initialBpm?: number; onSessionLogged?: () => void }) {
  const { settings, toast } = useApp()
  const [bpm, setBpm] = useState(settings?.metronome?.bpm ?? initialBpm)
  const [beats, setBeats] = useState(settings?.metronome?.beats ?? 4)
  const [subdivision, setSubdivision] = useState(settings?.metronome?.subdivision ?? 1)
  const [accent, setAccent] = useState(settings?.metronome?.accent ?? true)
  const [running, setRunning] = useState(false)
  const [current, setCurrent] = useState(-1)
  const [taps, setTaps] = useState<number[]>([])
  const engine = useRef<MetronomeEngine | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!engine.current) {
      engine.current = new MetronomeEngine()
      engine.current.onBeat = (beat, isAccent) => setCurrent(beat + (isAccent ? 1 : 1))
    }
    const e = engine.current
    e.bpm = bpm
    e.beats = beats
    e.subdivision = subdivision
    e.accent = accent
  }, [bpm, beats, subdivision, accent])

  useEffect(() => {
    if (running) {
      timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000)
      return () => { if (timerRef.current) window.clearInterval(timerRef.current) }
    }
    return undefined
  }, [running])

  useEffect(() => () => { engine.current?.stop(); if (timerRef.current) window.clearInterval(timerRef.current) }, [])

  const toggle = async () => {
    await resumeAudio()
    const e = engine.current!
    if (running) {
      e.stop()
      setRunning(false)
      setCurrent(-1)
    } else {
      e.bpm = bpm
      e.beats = beats
      e.subdivision = subdivision
      e.accent = accent
      e.start()
      setRunning(true)
      setElapsed(0)
    }
  }

  const tap = () => {
    const now = Date.now()
    setTaps((prev) => {
      const next = [...prev.filter((t) => now - t < 3000), now]
      if (next.length >= 3) {
        const deltas = next.slice(1).map((t, i) => t - next[i])
        const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length
        const detected = Math.round(60000 / avg)
        if (detected >= 40 && detected <= 260) setBpm(detected)
      }
      return next
    })
  }

  const presets = [60, 70, 80, 90, 100, 110, 120, 140]
  const totalBeats = Math.floor(elapsed / (60 / bpm))

  const logSession = async () => {
    if (elapsed < 30) { toast('Pratica pelo menos 30 segundos antes de registar.', 'error'); return }
    try {
      await fetch('/api/practice/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': (await (await fetch('/api/auth/session', { credentials: 'same-origin' })).json()).csrf,
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          durationSeconds: elapsed,
          focus: `Metrónomo a ${bpm} BPM (${beats}/4)`,
          techniques: [],
        }),
      }).then((r) => { if (!r.ok) throw new Error('Falha ao registar') })
      setElapsed(0)
      onSessionLogged?.()
      toast('Sessão de metrónomo registada.', 'success')
    } catch {
      toast('Não foi possível registar a sessão.', 'error')
    }
  }

  return (
    <div className="grid two">
      <Card>
        <CardTitle title="Metrónomo" action={<span className="chip">{bpm} BPM</span>} />
        <div className="center">
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}>
            <input
              type="number" min={40} max={260} value={bpm}
              onChange={(e) => setBpm(Math.max(40, Math.min(260, Number(e.target.value) || 90)))}
              style={{
                background: 'transparent', border: 0, color: 'var(--text)', fontSize: '3rem',
                fontWeight: 700, letterSpacing: '-0.04em', width: 120, textAlign: 'center', outline: 'none',
              }}
              aria-label="Batidas por minuto"
            />
            <span className="muted">BPM</span>
          </div>
          <input
            type="range" min={40} max={240} value={bpm}
            onChange={(e) => setBpm(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--accent)' }}
          />
          <div className="beats">
            {Array.from({ length: beats }).map((_, i) => (
              <div key={i} className={`beat-dot ${current === i + 1 ? (i === 0 && accent ? 'accent' : 'on') : ''}`}>
                {i + 1}
              </div>
            ))}
          </div>
          <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
            <button className={`btn ${running ? 'danger' : 'primary'}`} onClick={() => void toggle()} style={{ minWidth: 120 }}>
              <Icon name={running ? 'stop' : 'play'} size={15} /> {running ? 'Parar' : 'Iniciar'}
            </button>
            <button className="btn" onClick={tap}><Icon name="timer" size={15} /> Tap tempo</button>
          </div>
          <div className="tiny muted" style={{ marginTop: 10 }}>
            {running ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')} · ${totalBeats} tempos` : 'Pronto'}
          </div>
        </div>
        <div className="divider" />
        <div className="form-grid">
          <Field label="Compasso">
            <select className="select" value={beats} onChange={(e) => setBeats(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7].map((b) => <option key={b} value={b}>{b}/4</option>)}
            </select>
          </Field>
          <Field label="Subdivisão">
            <select className="select" value={subdivision} onChange={(e) => setSubdivision(Number(e.target.value))}>
              <option value={1}>Tempos</option>
              <option value={2}>Colcheias</option>
              <option value={4}>Semicolcheias</option>
            </select>
          </Field>
        </div>
        <label className="checkbox" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={accent} onChange={(e) => setAccent(e.target.checked)} />
          Acentuar o primeiro tempo
        </label>
        <div className="row" style={{ gap: 6 }}>
          {presets.map((p) => (
            <button key={p} className={`chip click ${bpm === p ? 'active' : ''}`} onClick={() => setBpm(p)}>{p}</button>
          ))}
        </div>
        {elapsed >= 30 && (
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => void logSession()}>
            <Icon name="save" size={15} /> Registar {Math.floor(elapsed / 60)} min de prática
          </button>
        )}
      </Card>

      <Card>
        <CardTitle title="Como usar" />
        <ul style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.7 }} className="muted-2">
          <li>Escolhe um andamento em que consigas tocar sem erros.</li>
          <li>Sobe 4 BPM só depois de 3 repetições perfeitas.</li>
          <li>O primeiro tempo acentuado ajuda a manter o compasso.</li>
          <li>Usa subdivisões em colcheias para treinar mão direita.</li>
        </ul>
        <div className="divider" />
        <InfoNote>
          O metrónomo é gerado por Web Audio com agendamento antecipado (precisão sub-milissegundo no relógio de áudio).
          Não depende de ficheiros de som externos.
        </InfoNote>
      </Card>
    </div>
  )
}

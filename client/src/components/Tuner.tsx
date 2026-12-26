import { useEffect, useRef, useState } from 'react'
import { audioContext, centsOff, detectPitch, freqToMidi, midiToName, resumeAudio } from '../lib/audio'
import { noteToMidi, midiToFreq } from '@shared/music.mjs'
import { Card, CardTitle, InfoNote } from './ui'
import { Icon } from './Icons'

export function Tuner({ tuning, onConsent }: { tuning: string[]; onConsent?: (granted: boolean) => void }) {
  const [active, setActive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState<{ freq: number; note: string; cents: number; stringIndex: number; clarity: number } | null>(null)
  const [targetString, setTargetString] = useState<number | 'auto'>('auto')
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)

  const strings = tuning.map((note, i) => ({ note, freq: midiToFreq(noteToMidi(note)), number: tuning.length - i }))

  const stop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    analyserRef.current = null
    setActive(false)
    setReading(null)
  }

  useEffect(() => () => stop(), [])

  const start = async () => {
    setError(null)
    try {
      await resumeAudio()
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      streamRef.current = stream
      onConsent?.(true)
      const ctx = audioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 2048
      source.connect(analyser)
      analyserRef.current = analyser
      setActive(true)

      const buffer = new Float32Array(analyser.fftSize)
      const loop = () => {
        const node = analyserRef.current
        if (!node) return
        node.getFloatTimeDomainData(buffer)
        const { freq, clarity } = detectPitch(buffer, ctx.sampleRate)
        if (freq > 0 && clarity > 0.15) {
          const midi = freqToMidi(freq)
          const rounded = Math.round(midi)
          const stringIndex = pickString(midi, strings, targetString)
          const target = strings[stringIndex]
          const cents = target ? centsOff(freq, target.freq) : 0
          setReading({ freq, note: midiToName(rounded), cents, stringIndex, clarity })
        }
        rafRef.current = requestAnimationFrame(loop)
      }
      rafRef.current = requestAnimationFrame(loop)
    } catch (err) {
      setError('Não foi possível aceder ao microfone. Autoriza o acesso nas definições do navegador.')
      onConsent?.(false)
    }
  }

  const current = reading ? strings[reading.stringIndex] : null
  const cents = reading?.cents ?? 0
  const inTune = Math.abs(cents) < 5

  return (
    <div className="grid two">
      <Card>
        <CardTitle title="Afinador" action={<span className={`chip ${inTune && active ? 'ok' : ''}`}>{inTune && active ? 'afinado' : 'a ouvir'}</span>} />
        <div className="center stack" style={{ gap: 14 }}>
          <div className="tuner-note" style={{ color: inTune && active ? 'var(--success)' : 'var(--text)' }}>
            {active ? (reading?.note ?? '—') : '—'}
          </div>
          <div className="tiny muted">
            {active && current ? `Corda alvo: ${current.note.replace(/\d/, '')} (${current.freq.toFixed(1)} Hz)` : 'Liga o microfone para começar'}
          </div>
          <div className="cents-bar" style={{ width: '100%' }}>
            <div className="cents-center" />
            <div className="cents-needle" style={{ left: `${Math.min(96, Math.max(4, 50 + (cents / 50) * 46))}%` }} />
          </div>
          <div className="row between tiny muted" style={{ width: '100%' }}>
            <span>-50 cents</span>
            <span style={{ color: inTune && active ? 'var(--success)' : undefined }}>{active ? `${cents > 0 ? '+' : ''}${cents.toFixed(0)} cents` : '0'}</span>
            <span>+50</span>
          </div>
          <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
            {!active ? (
              <button className="btn primary" onClick={() => void start()}><Icon name="mic" size={16} /> Ligar microfone</button>
            ) : (
              <button className="btn danger" onClick={stop}>Parar</button>
            )}
            <select className="select" style={{ width: 'auto' }}
              value={String(targetString)}
              onChange={(e) => setTargetString(e.target.value === 'auto' ? 'auto' : Number(e.target.value))}>
              <option value="auto">Corda automática</option>
              {strings.map((s, i) => <option key={s.note} value={i}>Corda {s.number} — {s.note.replace(/\d/, '')}</option>)}
            </select>
          </div>
          {error && <div className="chip bad">{error}</div>}
        </div>
      </Card>

      <Card>
        <CardTitle title="Afinação de referência" />
        <div className="list">
          {strings.map((s, i) => {
            const isCurrent = reading?.stringIndex === i && active
            const deviation = isCurrent ? reading!.cents : null
            return (
              <div key={s.note} className="list-item">
                <div className="cover" style={{ width: 34, height: 34, flexBasis: 34 }}>{s.number}</div>
                <div style={{ flex: 1 }}>
                  <div className="title">{s.note.replace(/\d/, '')}<span className="tiny muted"> · {s.note}</span></div>
                  <div className="sub">{s.freq.toFixed(2)} Hz</div>
                </div>
                {deviation !== null && (
                  <span className={`chip ${Math.abs(deviation) < 5 ? 'ok' : Math.abs(deviation) < 20 ? 'warn' : 'bad'}`}>
                    {deviation > 0 ? '+' : ''}{deviation.toFixed(0)} c
                  </span>
                )}
                <button className="btn ghost icon" title="Ouvir referência"
                  onClick={async () => {
                    await resumeAudio()
                    const { pluck } = await import('../lib/audio')
                    pluck(noteToMidi(s.note), 0, 2.4, 0.2)
                  }}>
                  <Icon name="play" size={14} />
                </button>
              </div>
            )
          })}
        </div>
        <div className="divider" />
        <InfoNote>
          A análise é feita localmente no navegador (autocorrelação sobre o sinal do microfone). Nada é gravado nem
          enviado para o servidor. Autoriza o microfone apenas quando quiseres afinar.
        </InfoNote>
      </Card>
    </div>
  )
}

function pickString(midi: number, strings: { note: string; freq: number }[], target: number | 'auto') {
  if (target !== 'auto') return target
  let best = 0
  let bestDiff = Infinity
  strings.forEach((s, i) => {
    const diff = Math.abs(freqToMidi(s.freq) - midi)
    if (diff < bestDiff) { bestDiff = diff; best = i }
  })
  return best
}

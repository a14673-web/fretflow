import { useEffect, useMemo, useRef, useState } from 'react'
import type { Score, ScoreNote } from '../lib/notation'
import { noteNameOf } from '../lib/notation'
import { pluck, audioContext, resumeAudio } from '../lib/audio'
import { Icon } from './Icons'

const STAFF_STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const ACCIDENTAL = ['', '#', '', '#', '', '', '#', '', '#', '', '#', '']

function diatonicIndex(midi: number): number {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const stepIndex = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 }[pc] ?? 0
  return octave * 7 + stepIndex
}

/**
 * Visualizador de tablatura + pauta, com reprodução, cursor, zoom e repetição.
 * A notação é uma representação de linha melódica (uma voz), não engraving completo.
 */
export function TabView({
  score, showStaff = true, showTab = true, zoom = 1, bpmOverride,
}: {
  score: Score
  showStaff?: boolean
  showTab?: boolean
  zoom?: number
  bpmOverride?: number
}) {
  const [playing, setPlaying] = useState(false)
  const [cursorBeat, setCursorBeat] = useState<number | null>(null)
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState(false)
  const rafRef = useRef<number | null>(null)
  const stopRef = useRef<() => void>(() => {})

  const tempo = (bpmOverride ?? score.tempo) * speed
  const beatsPerMeasure = (score.timeSignature[0] * 4) / score.timeSignature[1]
  const beatWidth = 42 * zoom
  const measureWidth = beatsPerMeasure * beatWidth + 26
  const measureCount = Math.max(1, Math.ceil(score.totalBeats / beatsPerMeasure))
  const stringGap = 15 * Math.max(0.85, Math.min(1.3, zoom))
  const tabTop = showStaff ? 96 : 34
  const tabHeight = (score.tuning.length - 1) * stringGap
  const width = measureCount * measureWidth + 60
  const height = tabTop + tabHeight + (showTab ? 46 : 70)

  const grouped = useMemo(() => {
    const map = new Map<number, ScoreNote[]>()
    for (const n of score.notes) {
      const beat = Math.round(n.start * 8) / 8
      const list = map.get(beat) ?? []
      list.push(n)
      map.set(beat, list)
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0])
  }, [score.notes])

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    stopRef.current()
  }, [])

  const stop = () => {
    stopRef.current()
    setPlaying(false)
    setCursorBeat(null)
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
  }

  const play = async () => {
    await resumeAudio()
    stop()
    setPlaying(true)
    const ctx = audioContext()
    const secondsPerBeat = 60 / tempo
    const t0 = ctx.currentTime + 0.12
    const startBeat = 0
    let lastBeat = 0

    for (const [beat, notes] of grouped) {
      const offset = (beat - startBeat) * secondsPerBeat
      notes.forEach((n, i) => pluck(n.midi, offset + i * 0.012, Math.max(0.55, n.duration * secondsPerBeat * 0.95)))
    }
    const totalSeconds = score.totalBeats * secondsPerBeat
    const tick = () => {
      const elapsed = ctx.currentTime - t0
      const beat = Math.max(0, elapsed / secondsPerBeat)
      if (beat !== lastBeat) { lastBeat = beat; setCursorBeat(beat) }
      if (elapsed > totalSeconds) {
        if (loop) { void play() } else { stop() }
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    stopRef.current = () => { /* permite parar limpo */ }
  }

  const xFor = (beat: number) => {
    const measure = Math.floor(beat / beatsPerMeasure)
    const inMeasure = beat - measure * beatsPerMeasure
    return 34 + measure * measureWidth + inMeasure * beatWidth
  }

  const yForString = (string: number) => tabTop + (string - 1) * stringGap

  const staffTop = 40
  const staffGap = 7

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary sm" onClick={() => (playing ? stop() : void play())}>
            <Icon name={playing ? 'pause' : 'play'} size={14} /> {playing ? 'Parar' : 'Reproduzir'}
          </button>
          <div className="seg">
            {[0.5, 0.75, 1, 1.25].map((s) => (
              <button key={s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)}>{s}×</button>
            ))}
          </div>
          <button className={`btn sm ${loop ? 'primary' : ''}`} onClick={() => setLoop((v) => !v)}>
            <Icon name="loop" size={14} /> Repetir
          </button>
        </div>
        <div className="tiny muted">
          {tempo.toFixed(0)} BPM · {score.timeSignature[0]}/{score.timeSignature[1]} · {score.totalBeats} tempos
        </div>
      </div>

      <div className="score-shell">
        <svg width={Math.max(width, 360)} height={height} role="img" aria-label="Tablatura e partitura">
          {/* pauta */}
          {showStaff && (
            <g>
              {Array.from({ length: 5 }).map((_, i) => (
                <line key={i} x1={20} x2={width - 20} y1={staffTop + i * staffGap} y2={staffTop + i * staffGap}
                  stroke="#3a3d42" strokeWidth={0.8} />
              ))}
              <text x={22} y={staffTop + 26} fontSize={34} fill="#24262a" fontFamily="serif">𝄞</text>
              {grouped.map(([beat, notes]) => notes.map((n, idx) => {
                const x = xFor(beat) + idx * 2
                const d = diatonicIndex(n.midi)
                // posição relativa: E4 (índice 30) na linha inferior da pauta
                const y = staffTop + 4 * staffGap - ((d - 30) * staffGap) / 2
                const pc = ((n.midi % 12) + 12) % 12
                const accidental = ACCIDENTAL[pc]
                return (
                  <g key={`${beat}-${idx}-${n.midi}`}>
                    {y < staffTop - staffGap && Array.from({ length: Math.ceil((staffTop - y) / staffGap) }).map((_, k) => (
                      <line key={k} x1={x - 5} x2={x + 5} y1={staffTop - k * staffGap} y2={staffTop - k * staffGap} stroke="#3a3d42" strokeWidth={0.6} />
                    ))}
                    <ellipse cx={x} cy={y} rx={4.2} ry={3.1} fill="#1d1f23" transform={`rotate(-18 ${x} ${y})`} />
                    <line x1={x + 4} x2={x + 4} y1={y} y2={y - 22} stroke="#1d1f23" strokeWidth={1.1} />
                    {accidental && <text x={x - 9} y={y + 3} fontSize={8} fill="#1d1f23">{accidental}</text>}
                  </g>
                )
              }))}
            </g>
          )}

          {/* tablatura */}
          {showTab && (
            <g>
              {score.tuning.map((_, i) => (
                <g key={i}>
                  <line x1={20} x2={width - 20} y1={tabTop + i * stringGap} y2={tabTop + i * stringGap}
                    stroke="#454a52" strokeWidth={0.9} />
                  <text x={12} y={tabTop + i * stringGap + 3.5} fontSize={9} fill="#6b7280" textAnchor="end">
                    {score.tuning[score.tuning.length - 1 - i].replace(/\d/g, '')}
                  </text>
                </g>
              ))}
              {Array.from({ length: measureCount + 1 }).map((_, m) => (
                <line key={m} x1={xFor(m * beatsPerMeasure) - 12} x2={xFor(m * beatsPerMeasure) - 12}
                  y1={tabTop - 4} y2={tabTop + tabHeight + 4} stroke="#2b2f36" strokeWidth={m === 0 ? 2.4 : 1} />
              ))}
              {grouped.map(([beat, notes]) => notes.map((n, idx) => (
                <text
                  key={`${beat}-${idx}-${n.string}-${n.fret}`}
                  x={xFor(beat) + idx * 11}
                  y={yForString(n.string) + 3.4}
                  fontSize={11 * Math.max(0.9, Math.min(1.25, zoom))}
                  fontFamily="var(--mono)" fill="#1b1d21" fontWeight={600} textAnchor="middle"
                >
                  {n.fret}
                </text>
              )))}
            </g>
          )}

          {/* cursor de reprodução */}
          {cursorBeat !== null && (
            <line
              x1={xFor(cursorBeat)} x2={xFor(cursorBeat)}
              y1={showStaff ? staffTop - 10 : tabTop - 10} y2={tabTop + tabHeight + 10}
              stroke="#e0892b" strokeWidth={1.6} opacity={0.9}
            />
          )}
        </svg>
      </div>

      <div className="row tiny muted" style={{ gap: 14 }}>
        <span>Afinação: {score.tuning.join(' ')}</span>
        <span>Notas: {score.notes.length}</span>
        {score.notes[0] && <span>Primeira nota: {noteNameOf(score.notes[0].midi)}</span>}
        <span>Origem: {score.source}</span>
      </div>
      {score.warnings?.length ? (
        <div className="chip warn" style={{ alignSelf: 'flex-start' }}><Icon name="warning" size={13} /> {score.warnings.join(' ')}</div>
      ) : null}
    </div>
  )
}

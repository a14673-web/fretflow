import { useEffect, useMemo, useRef, useState } from 'react'
import { useApi, useApp, errorMessage } from '../lib/store'
import { del, post } from '../lib/api'
import { Card, CardTitle, EmptyState, Field, InfoNote, Loading } from '../components/ui'
import { Icon } from '../components/Icons'
import { Fretboard, type FretMark } from '../components/Fretboard'
import { audioContext, pluck, resumeAudio, strumChord } from '../lib/audio'
import { SCALES, noteIndex, scaleNotes, noteToMidi, CHORD_SUFFIX } from '@shared/music.mjs'
import type { Chord } from '../lib/types'

const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const PROGRESSION_OPTIONS = [
  { id: 'i-iv-v', label: 'i – IV – V (menor)' },
  { id: 'i-vi-iv-v', label: 'I – V – vi – IV (pop)' },
  { id: 'ii-v-i', label: 'ii – V – I (jazz)' },
  { id: '12bar-blues', label: 'Blues de 12 compassos' },
  { id: 'i-v-vi-iii-iv', label: 'I – V – vi – iii – IV' },
  { id: 'i-bvii-iv', label: 'I – bVII – IV (rock)' },
]

type Backing = {
  key: string
  mode: string
  bpm: number
  progression: { id: string; name: string; degrees: number[] }
  chords: { degree: string; name: string; root: string; quality: string; notes: string[]; frets: { chordId: string } }[]
  scale: { id: string; notes: string[] }
  origin: string
}

export function ImprovisePage() {
  const { toast, defaultInstrument } = useApp()
  const tuning = defaultInstrument?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  const fretCount = Math.min(defaultInstrument?.fret_count ?? 12, 15)

  const [root, setRoot] = useState('A')
  const [mode, setMode] = useState<'minor' | 'major'>('minor')
  const [progression, setProgression] = useState('i-iv-v')
  const [bpm, setBpm] = useState(80)
  const [scaleId, setScaleId] = useState('pentatonicMinor')
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState<'all' | 'low' | 'high'>('all')
  const timers = useRef<number[]>([])
  const loopRef = useRef<number | null>(null)

  const backing = useApi<Backing>(`/library/improv/backing?root=${encodeURIComponent(root)}&mode=${mode}&progression=${progression}&bpm=${bpm}`)
  const exercises = useApi<{ exercises: { id: string; name: string; kind: string; config: Record<string, unknown> }[] }>('/library/exercises?kind=improv')
  const [chordDetail, setChordDetail] = useState<Record<string, Chord>>({})

  const notesOfScale = useMemo(() => {
    try { return scaleNotes(noteIndex(root), scaleId) } catch { return [] }
  }, [root, scaleId])

  const backingChordIds = (backing.data?.chords ?? []).map((c) => `${c.root}${CHORD_SUFFIX[c.quality] ?? ''}`).join(',')

  useEffect(() => {
    if (!backingChordIds) return
    const ids = backingChordIds.split(',').filter(Boolean)
    Promise.all(ids.map((id) => fetch(`/api/chords/${encodeURIComponent(id)}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)))
      .then((results) => {
        const map: Record<string, Chord> = {}
        results.forEach((r) => { if (r?.chord) map[r.chord.id] = r.chord })
        setChordDetail(map)
      })
  }, [backingChordIds])

  const marks: FretMark[] = useMemo(() => {
    const marks: FretMark[] = []
    const rootPc = noteIndex(root)
    tuning.forEach((open, idx) => {
      const string = tuning.length - idx
      for (let fret = 0; fret <= fretCount; fret++) {
        const midi = noteToMidi(open) + fret
        const pc = ((midi % 12) + 12) % 12
        const name = notesOfScale.find((n) => noteIndex(n) === pc)
        if (!name) continue
        if (position === 'low' && fret > 7) continue
        if (position === 'high' && fret < 5) continue
        marks.push({
          string, fret, label: name,
          tone: pc === rootPc ? 'root' : 'scale',
        })
      }
    })
    return marks
  }, [tuning, fretCount, notesOfScale, root, position])

  const stop = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
    if (loopRef.current) window.clearTimeout(loopRef.current)
    loopRef.current = null
    setPlaying(false)
  }

  useEffect(() => () => stop(), [])

  const startBacking = async () => {
    if (!backing.data) return
    await resumeAudio()
    stop()
    setPlaying(true)
    const secondsPerBeat = 60 / bpm
    const chords = backing.data.chords
    let index = 0

    const playChord = (chordIndex: number) => {
      const chord = chords[chordIndex]
      if (!chord) return
      const info = chordDetail[`${chord.root}${CHORD_SUFFIX[chord.quality] ?? ''}`]
      const pos = info?.positions?.[0]
      if (pos) {
        const midis = pos.notes.filter(Boolean).map((n) => noteToMidi(n as string))
        strumChord(midis, 0.02, secondsPerBeat * 1.6)
      } else {
        // fallback: notas teóricas do acorde
        chord.notes.forEach((n, i) => pluck(noteToMidi(`${n}3`) + (i > 2 ? 12 : 0), i * 0.02, secondsPerBeat))
      }
      // baixo na fundamental
      const bassName = `${chord.root}2`
      try { pluck(noteToMidi(bassName), 0, secondsPerBeat * 1.4, 0.16) } catch { /* nota fora de alcance */ }
      // pulso de percussão
      for (let beat = 0; beat < 4; beat++) {
        const ctx = audioContext()
        const t = ctx.currentTime + beat * secondsPerBeat
        if (beat === 0 || beat === 2) {
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.frequency.setValueAtTime(120, t)
          osc.frequency.exponentialRampToValueAtTime(60, t + 0.09)
          g.gain.setValueAtTime(0.15, t)
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
          osc.connect(g); g.connect(ctx.destination)
          osc.start(t); osc.stop(t + 0.14)
        }
      }
    }

    const scheduleLoop = () => {
      const barSeconds = secondsPerBeat * 4
      playChord(index)
      index = (index + 1) % chords.length
      loopRef.current = window.setTimeout(scheduleLoop, barSeconds * 1000)
    }
    scheduleLoop()
  }

  const saveExercise = async () => {
    try {
      await post('/library/exercises', {
        name: `${root} ${SCALES[scaleId]?.name ?? scaleId} · ${PROGRESSION_OPTIONS.find((p) => p.id === progression)?.label ?? progression}`,
        kind: 'improv',
        config: { root, mode, scaleId, progression, bpm },
      })
      exercises.reload()
      toast('Exercício guardado.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const loadExercise = (config: Record<string, unknown>) => {
    if (typeof config.root === 'string') setRoot(config.root)
    if (config.mode === 'major' || config.mode === 'minor') setMode(config.mode)
    if (typeof config.scaleId === 'string') setScaleId(config.scaleId)
    if (typeof config.progression === 'string') setProgression(config.progression)
    if (typeof config.bpm === 'number') setBpm(config.bpm)
  }

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Improvisar</h1>
          <p>
            Laboratório de improvisação: escolhe tonalidade, escala, progressão e andamento. A base harmónica é gerada
            por graus da escala — material original, não reprodução de obras.
          </p>
        </div>
        <div className="page-head-actions">
          <button className={`btn ${playing ? 'danger' : 'primary'}`} onClick={() => (playing ? stop() : void startBacking())}>
            <Icon name={playing ? 'stop' : 'play'} size={15} /> {playing ? 'Parar base' : 'Ouvir base'}
          </button>
          <button className="btn" onClick={() => void saveExercise()}><Icon name="save" size={15} /> Guardar exercício</button>
        </div>
      </div>

      <div className="grid two">
        <Card>
          <CardTitle title="Configuração" />
          <div className="form-grid">
            <Field label="Tónica">
              <select className="select" value={root} onChange={(e) => setRoot(e.target.value)}>
                {ROOTS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Modo / campo">
              <select className="select" value={mode} onChange={(e) => setMode(e.target.value as 'major' | 'minor')}>
                <option value="minor">Menor</option>
                <option value="major">Maior</option>
              </select>
            </Field>
            <Field label="Escala">
              <select className="select" value={scaleId} onChange={(e) => setScaleId(e.target.value)}>
                {Object.entries(SCALES).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Progressão">
              <select className="select" value={progression} onChange={(e) => setProgression(e.target.value)}>
                {PROGRESSION_OPTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </Field>
            <Field label={`Andamento: ${bpm} BPM`}>
              <input type="range" min={50} max={180} value={bpm} onChange={(e) => setBpm(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent)' }} />
            </Field>
            <Field label="Zona do braço">
              <select className="select" value={position} onChange={(e) => setPosition(e.target.value as typeof position)}>
                <option value="all">Braço completo</option>
                <option value="low">Casas 0–7 (caixa baixa)</option>
                <option value="high">Casas 5–12 (caixa alta)</option>
              </select>
            </Field>
          </div>
          <InfoNote>
            {SCALES[scaleId]?.name}: {notesOfScale.join(' · ')} — cor {SCALES[scaleId]?.mood}.
          </InfoNote>
        </Card>

        <Card>
          <CardTitle title="Harmonia gerada" action={backing.data && <span className="chip">{backing.data.progression.name}</span>} />
          {backing.loading && <Loading rows={1} />}
          {backing.data && (
            <div className="list">
              {backing.data.chords.map((chord, i) => (
                <div key={`${chord.name}-${i}`} className="list-item">
                  <div className="cover" style={{ width: 34, height: 34, flexBasis: 34, fontSize: '0.72rem' }}>{chord.degree}</div>
                  <div style={{ flex: 1 }}>
                    <div className="title">{chord.name}</div>
                    <div className="sub">{chord.notes.join(' · ')}</div>
                  </div>
                  <button className="btn ghost icon" title="Ouvir acorde"
                    onClick={async () => {
                      await resumeAudio()
                      const info = chordDetail[`${chord.root}${CHORD_SUFFIX[chord.quality] ?? ''}`]
                      const pos = info?.positions?.[0]
                      if (pos) {
                        strumChord(pos.notes.filter(Boolean).map((n) => noteToMidi(n as string)), 0.03, 1.8)
                      } else {
                        chord.notes.forEach((n, k) => pluck(noteToMidi(`${n}3`), k * 0.03, 1.6))
                      }
                    }}>
                    <Icon name="play" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="divider" />
          <div className="tiny muted">{backing.data?.origin ?? ''}</div>
        </Card>
      </div>

      <Card>
        <CardTitle title="Escala no braço" action={<span className="chip accent">fundamental a dourado</span>} />
        <Fretboard tuning={tuning} fretCount={fretCount} marks={marks} height={210} showNoteNames />
      </Card>

      <div className="grid two">
        <Card>
          <CardTitle title="Exercícios guardados" />
          {exercises.loading && <Loading rows={1} />}
          {(exercises.data?.exercises.length ?? 0) === 0 ? (
            <p className="muted" style={{ fontSize: '0.9rem' }}>Ainda não guardaste laboratórios. Configura e usa «Guardar exercício».</p>
          ) : (
            <div className="list">
              {exercises.data?.exercises.map((ex) => (
                <div key={ex.id} className="list-item">
                  <div style={{ flex: 1 }}>
                    <div className="title" style={{ fontSize: '0.88rem' }}>{ex.name}</div>
                    <div className="sub">{ex.kind}</div>
                  </div>
                  <button className="btn sm" onClick={() => loadExercise(ex.config)}>Carregar</button>
                  <button className="btn ghost icon" onClick={async () => {
                    try { await del(`/library/exercises/${ex.id}`); exercises.reload(); toast('Removido.', 'success') } catch (err) { toast(errorMessage(err), 'error') }
                  }}><Icon name="trash" size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardTitle title="Relação escala ↔ acordes" />
          <p className="muted-2" style={{ fontSize: '0.9rem' }}>
            A base usa acordes do campo harmónico de {root} {mode === 'minor' ? 'menor' : 'maior'}. Sobre cada acorde,
            as notas da escala que pertencem ao acorde funcionam como notas de repouso (alvos); as restantes criam
            tensão e movimento.
          </p>
          <ul style={{ paddingLeft: 18, fontSize: '0.88rem', lineHeight: 1.65 }} className="muted-2">
            <li>Começa frases nos tempos fortes com notas do acorde.</li>
            <li>Usa pausas: o silêncio também é frase.</li>
            <li>Repete um motivo e varia-o (pergunta-resposta).</li>
            <li>Termina cada frase numa nota estável (1ª, 3ª ou 5ª do acorde).</li>
          </ul>
          {backing.data && (
            <InfoNote>
              Notas da escala: {backing.data.scale.notes.join(' · ')}. Escala sugerida para este campo: {SCALES[backing.data.scale.id]?.name ?? backing.data.scale.id}.
            </InfoNote>
          )}
        </Card>
      </div>
    </div>
  )
}

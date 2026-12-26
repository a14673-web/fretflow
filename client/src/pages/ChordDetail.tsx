import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { put } from '../lib/api'
import { Card, CardTitle, EmptyState, InfoNote, Loading } from '../components/ui'
import { ChordDiagram } from '../components/ChordDiagram'
import { Icon } from '../components/Icons'
import { resumeAudio, strumChord } from '../lib/audio'
import { noteToMidi } from '@shared/music.mjs'
import type { Chord } from '../lib/types'

export function ChordDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { toast } = useApp()
  const data = useApi<{ chord: Chord }>(id ? `/chords/${encodeURIComponent(id)}` : null)
  const [selected, setSelected] = useState(0)

  const chord = data.data?.chord

  const playPosition = async (index: number) => {
    if (!chord) return
    const pos = chord.positions[index]
    if (!pos) return
    await resumeAudio()
    const midis = pos.notes.filter(Boolean).map((n) => noteToMidi(n as string))
    strumChord(midis, 0.045, 2)
  }

  const setState = async (body: Record<string, unknown>) => {
    if (!chord) return
    try {
      await put(`/chords/${encodeURIComponent(chord.id)}/state`, body)
      data.reload()
      toast('Guardado na base de dados.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  if (data.loading) return <Loading rows={3} />
  if (data.error || !chord) {
    return <EmptyState icon="grid" title="Acorde não encontrado" description={data.error ?? 'Verifica o nome do acorde.'}
      action={<Link className="btn" to="/chords">Voltar à biblioteca</Link>} />
  }

  const position = chord.positions[Math.min(selected, chord.positions.length - 1)]

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <Link className="btn ghost sm" to="/chords" style={{ alignSelf: 'flex-start' }}>
        <Icon name="arrowLeft" size={15} /> Acordes
      </Link>

      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div>
          <h1>{chord.name}</h1>
          <p className="muted-2" style={{ margin: '4px 0 8px' }}>
            {chord.family} · {chord.category} · fundamental {chord.root}
          </p>
          <div className="row" style={{ gap: 6 }}>
            <span className="chip">Notas: {chord.notes.join(' · ')}</span>
            <span className="chip">Intervalos: {chord.intervals.join(' · ')}</span>
            <span className="chip">Dificuldade {chord.difficulty}/5</span>
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className={`btn ${chord.is_favorite ? 'primary' : ''}`} onClick={() => void setState({ isFavorite: !chord.is_favorite })}>
            <Icon name={chord.is_favorite ? 'starFill' : 'star'} size={15} /> {chord.is_favorite ? 'Favorito' : 'Favoritar'}
          </button>
          <button
            className={`btn ${chord.user_status === 'mastered' ? 'primary' : ''}`}
            onClick={() => void setState({ status: chord.user_status === 'mastered' ? 'none' : 'mastered' })}
          >
            <Icon name="check" size={15} /> {chord.user_status === 'mastered' ? 'Dominado' : 'Marcar dominado'}
          </button>
          <button
            className={`btn ${chord.user_status === 'practicing' ? 'primary' : ''}`}
            onClick={() => void setState({ status: chord.user_status === 'practicing' ? 'none' : 'practicing' })}
          >
            Em treino
          </button>
        </div>
      </div>

      <div className="grid two">
        <Card>
          <CardTitle title={position?.label ?? 'Posição'} />
          <div style={{ display: 'grid', placeItems: 'center' }}>
            {position && <ChordDiagram position={position} size={230} showNotes />}
          </div>
          <div className="row" style={{ justifyContent: 'center', gap: 8, marginTop: 8 }}>
            <button className="btn primary sm" onClick={() => void playPosition(selected)}>
              <Icon name="play" size={13} /> Ouvir
            </button>
          </div>
          {position && (
            <div className="stack tiny muted" style={{ marginTop: 12, gap: 4 }}>
              <div>Cordas: {position.frets.map((f) => (f < 0 ? '×' : f)).join(' ')} (graves → agudas)</div>
              <div>Dedos: {position.fingers.map((f) => (f > 0 ? f : '—')).join(' ')}</div>
              <div>Notas por corda: {position.notes.map((n) => n ?? '×').join(' ')}</div>
              {position.barres.length > 0 && (
                <div>Pestana: casa {position.barres[0].fret} (cordas {position.barres[0].fromString}–{position.barres[0].toString})</div>
              )}
            </div>
          )}
        </Card>

        <Card>
          <CardTitle title="Construção teórica" />
          <p style={{ fontSize: '0.92rem' }}>{chord.construction}</p>
          <div className="divider" />
          <h3 style={{ fontSize: '0.92rem', marginBottom: 8 }}>Posições alternativas ({chord.positions.length})</h3>
          <div className="chord-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))' }}>
            {chord.positions.map((p, i) => (
              <button
                key={i}
                className="chord-card"
                style={{ padding: 6, borderColor: i === selected ? 'var(--accent)' : undefined }}
                onClick={() => setSelected(i)}
              >
                <ChordDiagram position={p} size={100} />
                <div className="tiny muted center">{p.label}</div>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <InfoNote>
        As notas de cada posição são calculadas a partir da afinação standard (E A D G B E) e validadas contra a fórmula
        do acorde. Acordes com pestana mostram a casa base no diagrama.
      </InfoNote>
    </div>
  )
}

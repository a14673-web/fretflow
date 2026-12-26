import { useMemo, useState } from 'react'
import { useApi } from '../lib/store'
import { put } from '../lib/api'
import { Card, CardTitle, Field, InlineError, InfoNote, Loading, Pills } from '../components/ui'
import { ChordDiagram } from '../components/ChordDiagram'
import { resumeAudio, strumChord } from '../lib/audio'
import {
  QUALITY_LABELS, voicingMidis, type ChordDetail, type ChordListItem, type Voicing,
} from '../lib/music'
import type { ChordPosition } from '../lib/types'

const QUALITY_ORDER = [
  'major', 'minor', 'dom7', 'maj7', 'min7', 'minmaj7', 'six', 'min6', 'sus2', 'sus4',
  'dim', 'dim7', 'aug', 'm7b5', 'five', 'add9', 'nine', 'maj9', 'min9',
]

const TUNING_OPTIONS = [
  { id: 'standard', label: 'Standard (E A D G B E)' },
  { id: 'dropD', label: 'Drop D (D A D G B E)' },
  { id: 'halfStepDown', label: 'Meio-tom abaixo' },
  { id: 'fullStepDown', label: 'Um tom abaixo' },
  { id: 'openG', label: 'Open G' },
  { id: 'openD', label: 'Open D' },
  { id: 'dadgad', label: 'DADGAD' },
]

const TUNING_NOTES: Record<string, string[]> = {
  standard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  dropD: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  halfStepDown: ['D#2', 'G#2', 'C#3', 'F#3', 'A#3', 'D#4'],
  fullStepDown: ['D2', 'G2', 'C3', 'F3', 'A3', 'D4'],
  openG: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'],
  openD: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'],
  dadgad: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'],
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

export function LibraryPage() {
  const [search, setSearch] = useState('')
  const [quality, setQuality] = useState<string | null>(null)
  const [tuning, setTuning] = useState('standard')
  const [capo, setCapo] = useState(0)
  const [selected, setSelected] = useState<string | null>('C')
  const [positionIndex, setPositionIndex] = useState(0)

  const query = useMemo(() => {
    const qs = new URLSearchParams({ limit: '400', tuning, capo: String(capo) })
    if (search.trim()) qs.set('search', search.trim())
    if (quality) qs.set('quality', quality)
    return `/music/chords?${qs.toString()}`
  }, [search, quality, tuning, capo])

  const list = useApi<{ chords: ChordListItem[]; total: number }>(query)
  const stats = useApi<{ library: { chords: number; qualities: number; valid_voicings: number; invalid_voicings: number; rhythms: number } }>('/music/library')
  const detail = useApi<{ chord: ChordDetail }>(selected ? `/music/chords/${encodeURIComponent(selected)}?tuning=${tuning}&capo=${capo}` : null)

  const play = async (voicing: Voicing) => {
    await resumeAudio()
    const midis = voicingMidis(voicing, TUNING_NOTES[tuning] ?? TUNING_NOTES.standard, capo)
    if (midis.length) strumChord(midis, 0.04, 2)
  }

  const toggleFavorite = async (chord: ChordListItem) => {
    await put(`/chords/${chord.id}/state`, { isFavorite: true })
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card>
        <CardTitle
          title="Biblioteca de acordes"
          action={stats.data && (
            <span className="tiny muted">
              {stats.data.library.chords} acordes · {stats.data.library.qualities} qualidades · {stats.data.library.valid_voicings} posições válidas
            </span>
          )}
        />
        <p className="tiny muted" style={{ marginTop: 0 }}>
          Todos os acordes vêm das suas fórmulas de intervalos e todas as posições passaram pelo validador
          (notas do acorde, extensão da mão, número de dedos, fundamental no baixo).
          {stats.data && stats.data.library.invalid_voicings > 0 && (
            <> {stats.data.library.invalid_voicings} posições antigas do catálogo não passaram na validação e estão excluídas.</>
          )}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Procurar">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cmaj7, sus4, dó…" />
          </Field>
          <Field label="Afinação">
            <select value={tuning} onChange={(e) => setTuning(e.target.value)}>
              {TUNING_OPTIONS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Capotraste">
            <input type="number" min={0} max={12} value={capo}
              onChange={(e) => setCapo(Math.max(0, Math.min(12, Number(e.target.value) || 0)))} />
          </Field>
        </div>
        <Pills
          options={[{ value: '', label: 'Todas' }, ...QUALITY_ORDER.map((q) => ({ value: q, label: QUALITY_LABELS[q] ?? q }))]}
          value={quality ?? ''}
          onChange={(value) => setQuality(value ? String(value) : null)}
        />
        {quality && (
          <InfoNote>
            As qualidades são calculadas a partir dos intervalos; acordes com a mesma fundamental e qualidade
            mostram todas as escritas alternativas (por exemplo Cmaj7 = CM7 = CΔ7).
          </InfoNote>
        )}
      </Card>

      <div className="library-layout">
        <Card>
          <CardTitle title="Acordes" action={list.data && <span className="tiny muted">{list.data.total} resultados</span>} />
          <InlineError message={list.error} />
          {list.loading && !list.data && <Loading rows={4} />}
          <div className="chord-library-grid">
            {(list.data?.chords ?? []).map((chord) => (
              <button
                key={chord.id}
                type="button"
                className={`chord-card${selected === chord.name ? ' selected' : ''}`}
                onClick={() => { setSelected(chord.name); setPositionIndex(0) }}
              >
                {chord.bestPosition ? (
                  <ChordDiagram position={asPosition(chord.bestPosition, chord.name)} size={104} />
                ) : (
                  <div className="tiny muted" style={{ height: 104, display: 'grid', placeItems: 'center' }}>
                    sem posição tocável
                  </div>
                )}
                <strong>{chord.name}</strong>
                <span className="tiny muted">{chord.notes.join(' · ')}</span>
                <span className="tiny muted">
                  dif. {chord.difficulty}/5 · {chord.validPositions} pos.
                </span>
              </button>
            ))}
          </div>
          {list.data && !list.data.chords.length && <p className="muted">Nenhum acorde com este filtro.</p>}
        </Card>

        <Card>
          <CardTitle
            title={detail.data ? detail.data.chord.name : 'Detalhe do acorde'}
            action={detail.data && <span className="pill">{QUALITY_LABELS[detail.data.chord.quality] ?? detail.data.chord.quality}</span>}
          />
          <InlineError message={detail.error} />
          {!detail.data && !detail.loading && <p className="muted">Escolhe um acorde na lista.</p>}
          {detail.data && (
            <div className="stack" style={{ gap: 10 }}>
              <div className="stack" style={{ gap: 2 }}>
                <span className="tiny muted">Notas</span>
                <strong>{detail.data.chord.notes.join(' – ')}</strong>
                <span className="tiny muted">{detail.data.chord.construction}</span>
                <span className="tiny muted">Intervalos: {detail.data.chord.intervals.join(' – ')}</span>
                {detail.data.chord.aliases.length > 0 && (
                  <span className="tiny muted">Também escrito: {detail.data.chord.aliases.join(', ')}</span>
                )}
              </div>

              {detail.data.chord.positions.length === 0 ? (
                <InfoNote>Sem posições tocáveis na biblioteca para esta afinação e capotraste.</InfoNote>
              ) : (
                <>
                  <div className="row" style={{ gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div className="stack" style={{ gap: 4, alignItems: 'center' }}>
                      <ChordDiagram
                        position={asPosition(detail.data.chord.positions[positionIndex], detail.data.chord.name)}
                        size={168}
                        showNotes
                      />
                      <button className="btn tiny" onClick={() => void play(detail.data!.chord.positions[positionIndex])}>
                        Ouvir
                      </button>
                    </div>
                    <div className="stack" style={{ gap: 6, flex: 1, minWidth: 180 }}>
                      <span className="tiny muted">
                        Posição {positionIndex + 1} de {detail.data.chord.positions.length} · {detail.data.chord.positions[positionIndex].label}
                      </span>
                      <span className="tiny muted">
                        Base: traste {detail.data.chord.positions[positionIndex].baseFret} ·
                        dificuldade {detail.data.chord.positions[positionIndex].difficulty}/5 ·
                        origem: {detail.data.chord.positions[positionIndex].source === 'catalog'
                          ? 'catálogo verificado' : 'calculada e validada'}
                      </span>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {detail.data.chord.positions.map((position, index) => (
                          <button key={index} className={`btn tiny${index === positionIndex ? ' primary' : ''}`}
                            onClick={() => setPositionIndex(index)}>
                            {index + 1}{position.label?.toLowerCase().includes('aberta') ? 'ª aberta' : ''}
                          </button>
                        ))}
                      </div>
                      <button className="btn tiny" onClick={() => void toggleFavorite(detail.data!.chord as any)}>
                        Marcar como favorito
                      </button>
                    </div>
                  </div>
                  <InfoNote>
                    As posições são sugestões de execução do acorde. Não são, nem pretendem ser, a posição exata
                    tocada numa gravação concreta.
                  </InfoNote>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

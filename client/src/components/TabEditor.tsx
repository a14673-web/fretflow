import { useMemo, useState } from 'react'
import type { Score, ScoreNote } from '../lib/notation'
import { midiForNote, totalBeatsOf } from '../lib/notation'
import { pluck, resumeAudio } from '../lib/audio'
import { Field } from './ui'
import { Icon } from './Icons'

const STEPS_PER_MEASURE = 8 // colcheias em 4/4
const STRING_LABELS = ['e', 'B', 'G', 'D', 'A', 'E']

/** Editor de tablatura por grelha: cada coluna é uma colcheia. */
export function TabEditor({
  tuning, initial, onSave, saving,
}: {
  tuning: string[]
  initial?: Score | null
  onSave: (score: Score) => void
  saving?: boolean
}) {
  const [title, setTitle] = useState(initial?.title ?? 'Exercício')
  const [tempo, setTempo] = useState(initial?.tempo ?? 84)
  const [measures, setMeasures] = useState(4)
  const [grid, setGrid] = useState<string[][]>(() => {
    const rows = tuning.map(() => Array(STEPS_PER_MEASURE * 4).fill(''))
    if (initial) {
      for (const n of initial.notes) {
        const step = Math.round(n.start * 2)
        const row = tuning.length - n.string
        if (row >= 0 && row < rows.length) {
          if (step >= rows[row].length) rows[row] = [...rows[row], ...Array(step - rows[row].length + 1).fill('')]
          rows[row][step] = String(n.fret)
        }
      }
    }
    return rows
  })

  const columns = measures * STEPS_PER_MEASURE

  const setCell = (row: number, col: number, value: string) => {
    const cleaned = value.replace(/[^0-9]/g, '').slice(0, 2)
    setGrid((prev) => prev.map((r, ri) => (ri === row ? r.map((c, ci) => (ci === col ? cleaned : c)) : r)))
  }

  const score: Score = useMemo(() => {
    const notes: ScoreNote[] = []
    grid.forEach((row, ri) => {
      row.slice(0, columns).forEach((cell, col) => {
        if (!cell) return
        const string = tuning.length - ri
        const fret = Number(cell)
        if (!Number.isFinite(fret)) return
        notes.push({
          string, fret,
          start: col / 2, // colcheia = 0.5 tempo
          duration: 0.5,
          midi: midiForNote(tuning, string, fret),
        })
      })
    })
    return {
      title, tempo, timeSignature: [4, 4], tuning, notes,
      totalBeats: Math.max(totalBeatsOf(notes, 4), columns / 2),
      source: 'authored',
    }
  }, [grid, columns, tempo, title, tuning])

  const playColumn = async (col: number) => {
    await resumeAudio()
    grid.forEach((row, ri) => {
      const cell = row[col]
      if (!cell) return
      const string = tuning.length - ri
      pluck(midiForNote(tuning, string, Number(cell)), 0, 1.4)
    })
  }

  const playAll = async () => {
    await resumeAudio()
    const step = 0.5 * (60 / tempo)
    score.notes.forEach((n) => pluck(n.midi, n.start * (60 / tempo), Math.max(0.5, step * 1.8)))
  }

  return (
    <div className="stack">
      <div className="form-grid">
        <Field label="Nome do exercício">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Andamento (BPM)">
          <input className="input" type="number" min={40} max={240} value={tempo}
            onChange={(e) => setTempo(Number(e.target.value) || 84)} />
        </Field>
        <Field label="Compassos">
          <input className="input" type="number" min={1} max={12} value={measures}
            onChange={(e) => setMeasures(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} />
        </Field>
      </div>

      <div className="row between">
        <div className="tiny muted">Cada coluna = uma colcheia (2 por tempo, 4/4). Escreve o número da casa.</div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm" onClick={() => void playAll()}><Icon name="play" size={13} /> Ouvir</button>
          <button className="btn sm" onClick={() => setGrid(tuning.map(() => Array(columns).fill('')))}>
            <Icon name="trash" size={13} /> Limpar
          </button>
        </div>
      </div>

      <div className="scroll-x">
        <div style={{ display: 'inline-block', minWidth: '100%' }}>
          {grid.map((row, ri) => (
            <div key={ri} className="row" style={{ gap: 0, flexWrap: 'nowrap' }}>
              <div className="tiny mono" style={{ width: 22, color: 'var(--text-3)' }}>
                {STRING_LABELS[tuning.length - 1 - ri] ?? '?'}
              </div>
              {Array.from({ length: columns }).map((_, col) => (
                <input
                  key={col}
                  value={row[col] ?? ''}
                  onChange={(e) => setCell(ri, col, e.target.value)}
                  onClick={() => void playColumn(col)}
                  inputMode="numeric"
                  style={{
                    width: 30, height: 30, textAlign: 'center', marginRight: 1, marginBottom: 1,
                    background: (col + 1) % STEPS_PER_MEASURE === 0 ? 'var(--surface-3)' : 'var(--bg-soft)',
                    border: '1px solid var(--line)', borderRadius: 5, color: 'var(--text)',
                    fontFamily: 'var(--mono)', fontSize: 12, padding: 0,
                  }}
                  aria-label={`Corda ${ri + 1}, coluna ${col + 1}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="row between">
        <div className="tiny muted">{score.notes.length} notas · {columns / 2} tempos</div>
        <button className="btn primary" disabled={saving || score.notes.length === 0} onClick={() => onSave(score)}>
          <Icon name="save" size={15} /> {saving ? 'A guardar…' : 'Guardar na biblioteca'}
        </button>
      </div>
    </div>
  )
}

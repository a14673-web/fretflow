import { useParams, Link } from 'react-router-dom'
import { useState } from 'react'
import { useApi, useApp, errorMessage } from '../lib/store'
import { post } from '../lib/api'
import { Loading, InlineError, Card, CardTitle, InfoNote } from '../components/ui'
import { Cover, DifficultyPill, AddToLibrary, KindPill } from '../components/discovery'
import { ChordChip } from '../components/ChordChip'
import type { Score } from '../lib/notation'
import { noteToMidi } from '@shared/music.mjs'
import { TabView } from '../components/TabView'

type Work = {
  id: string; title: string; artist: string; artistSlug: string | null; kind: string
  year: number | null; album: string | null; genres: string[]; techniques: string[]
  chords: string[] | null; capo: number | null; bpm: number | null
  about: string | null; tab: { string: number; frets: number[] }[] | null; tabAvailable: boolean
  rhythm: string | null; scale?: string | null; tonality?: string | null; position?: number | null
  rightsNote?: string | null; note?: string | null; verified?: boolean
}

type Detail = {
  work: Work
  artist?: { slug: string; name: string; genres: string[]; about: string } | null
  inLibrary: { id: string; status: string } | null
  notes: { id: string; body: string; created_at: string }[]
  difficulty: { level: number | null; label: string; factors: string[]; confidence: string; basis: string[]; verified: boolean }
}

/** Converte a tablatura do catálogo (corda + casas) num Score tocável. */
function tabToScore(tab: { string: number; frets: number[] }[], bpm: number): Score {
  const tuning = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  const notes: Score['notes'] = []
  let beat = 0
  const maxRows = Math.max(...tab.map((r) => r.frets.length), 1)
  for (let i = 0; i < maxRows; i += 1) {
    for (const row of tab) {
      const fret = row.frets[i]
      if (fret == null) continue
      const openIndex = tuning.length - row.string
      notes.push({
        string: row.string, fret, start: beat, duration: 0.5,
        midi: noteToMidi(tuning[Math.max(0, Math.min(tuning.length - 1, openIndex))]) + fret,
      })
    }
    beat += 0.5
  }
  return {
    title: '', tempo: bpm, timeSignature: [4, 4], tuning, notes,
    totalBeats: Math.max(beat, 4), source: 'authored',
  }
}

const CONFIDENCE: Record<string, string> = { high: 'dados suficientes', medium: 'dados parciais', low: 'poucos dados', unknown: 'sem dados' }

export function WorkPage() {
  const { id = '' } = useParams()
  const { toast } = useApp()
  const { data, loading, error, reload } = useApi<Detail>(`/discover/works/${encodeURIComponent(id)}`)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  if (loading && !data) return <Loading rows={4} />
  if (error) return <InlineError message={error} />
  if (!data) return null
  const { work } = data

  const saveNote = async () => {
    if (!note.trim()) return
    setBusy(true)
    try {
      await post('/me/notes', { targetType: work.kind === 'riff' ? 'riff' : work.kind === 'solo' ? 'solo' : 'work', targetId: work.id, body: note.trim() })
      setNote('')
      toast('Nota guardada.', 'success')
      reload()
    } catch (err) { toast(errorMessage(err), 'error') } finally { setBusy(false) }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="work-hero">
        <Cover title={work.title} subtitle={work.year ? String(work.year) : null} size={168} kind={work.kind} />
        <div style={{ flex: 1, minWidth: 260 }}>
          <div className="row" style={{ gap: 6, marginBottom: 6 }}>
            <KindPill kind={work.kind} />
            <DifficultyPill difficulty={data.difficulty} showUnknown />
            {work.verified && <span className="pill pill-pd">dados verificados</span>}
            {data.inLibrary && <span className="pill pill-lib">{data.inLibrary.status === 'learning' ? 'a aprender' : 'na biblioteca'}</span>}
          </div>
          <h1 style={{ fontSize: '1.9rem', margin: '2px 0 4px' }}>{work.title}</h1>
          <div style={{ marginBottom: 12 }}>
            {work.artistSlug
              ? <Link to={`/artists/${work.artistSlug}`} className="muted" style={{ color: 'var(--text-2)' }}>{work.artist}</Link>
              : <span className="muted">{work.artist}</span>}
            {work.album ? <span className="muted"> · {work.album}</span> : null}
          </div>

          <div className="meta-grid">
            <div className="meta-item">
              <div className="k">Acordes</div>
              <div className="v">{work.chords?.length ? work.chords.join(' · ') : '—'}
                {!work.chords?.length && <span className="verified-dot warn"> por verificar</span>}
              </div>
            </div>
            <div className="meta-item">
              <div className="k">Capotraste</div>
              <div className="v">{work.capo ? `casa ${work.capo}` : 'não indicado'}
                {!work.capo && <span className="verified-dot warn"> não verificado</span>}
              </div>
            </div>
            <div className="meta-item"><div className="k">Andamento</div><div className="v">{work.bpm ? `${work.bpm} BPM` : '—'}</div></div>
            <div className="meta-item"><div className="k">Tonalidade</div><div className="v">{work.tonality ?? '—'}</div></div>
            <div className="meta-item"><div className="k">Tablatura</div><div className="v">{work.tabAvailable ? 'disponível' : 'não incluída'}</div></div>
            <div className="meta-item"><div className="k">Géneros</div><div className="v">{work.genres.slice(0, 2).join(', ') || '—'}</div></div>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            {data.inLibrary
              ? <Link to={`/songs/${data.inLibrary.id}`} className="btn primary">Abrir na minha biblioteca</Link>
              : <AddToLibrary workId={work.id} status="want" label="Quero aprender" onDone={reload} />}
            {work.artistSlug && <Link to={`/artists/${work.artistSlug}`} className="btn">Ver artista</Link>}
          </div>
        </div>
      </div>

      {work.about && <Card><p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-2)' }}>{work.about}</p></Card>}

      {work.chords?.length ? (
        <Card>
          <CardTitle title="Acordes desta obra" action={<span className="tiny muted">toca para ouvir e ver posições</span>} />
          <div className="chord-inline-row">
            {work.chords.map((c) => <ChordChip key={c} name={c} />)}
          </div>
        </Card>
      ) : null}

      {work.tabAvailable && work.tab ? (
        <Card>
          <CardTitle title="Tablatura" action={<span className="tiny muted">material original / domínio público</span>} />
          <TabView score={tabToScore(work.tab, work.bpm ?? 90)} />
        </Card>
      ) : (
        <InfoNote>
          {work.rightsNote ?? 'Sem tablatura verificada para esta obra. Podes escrever a tua própria transcrição no editor de tablatura da tua biblioteca.'}
        </InfoNote>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Card>
          <CardTitle title="Como foi calculada a dificuldade" />
          {data.difficulty.level == null ? (
            <p className="muted" style={{ fontSize: '0.9rem', margin: 0 }}>
              Faltam dados musicais verificáveis (acordes, andamento) para calcular a dificuldade. Preferimos
              deixar «por determinar» a inventar uma classificação.
            </p>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              <div className="row" style={{ gap: 8 }}>
                <DifficultyPill difficulty={data.difficulty} showUnknown />
                <span className="tiny muted">confiança: {CONFIDENCE[data.difficulty.confidence]}</span>
              </div>
              <ul className="muted" style={{ fontSize: '0.86rem', margin: 0, paddingLeft: 18 }}>
                {data.difficulty.factors.slice(0, 6).map((f) => <li key={f}>{f}</li>)}
              </ul>
              <div className="tiny muted">Base: {data.difficulty.basis.join(', ')}</div>
            </div>
          )}
        </Card>

        <Card>
          <CardTitle title="Técnicas" />
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {work.techniques.length ? work.techniques.map((t) => <span key={t} className="pill">{t}</span>) : <span className="muted">Não indicadas.</span>}
          </div>
          <div className="divider" style={{ margin: '14px 0' }} />
          <CardTitle title="As minhas notas" />
          <textarea
            className="textarea" rows={3} placeholder="Ex.: o refrão pede pestana na 3ª casa…"
            value={note} onChange={(e) => setNote(e.target.value)}
          />
          <button className="btn primary tiny" style={{ marginTop: 8 }} onClick={() => void saveNote()} disabled={busy || !note.trim()}>
            {busy ? 'A guardar…' : 'Guardar nota'}
          </button>
          <div className="stack" style={{ gap: 8, marginTop: 14 }}>
            {data.notes.map((n) => (
              <div key={n.id} className="card" style={{ padding: 10, fontSize: '0.85rem' }}>{n.body}</div>
            ))}
            {!data.notes.length && <span className="tiny muted">Sem notas para este conteúdo.</span>}
          </div>
        </Card>
      </div>
    </div>
  )
}

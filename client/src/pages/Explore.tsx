import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { post } from '../lib/api'
import { Card, CardTitle, EmptyState, InfoNote, Loading } from '../components/ui'
import { Icon } from '../components/Icons'
import type { DiscoveryPiece } from '../lib/types'

export function ExplorePage() {
  const { toast, defaultInstrument } = useApp()
  const [params] = useSearchParams()
  const [search, setSearch] = useState('')
  const [genre, setGenre] = useState<string | null>(null)
  const [difficulty, setDifficulty] = useState<number | null>(null)
  const [technique, setTechnique] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(params.get('piece'))

  const query = useMemo(() => {
    const qs = new URLSearchParams()
    if (search) qs.set('search', search)
    if (genre) qs.set('genre', genre)
    if (difficulty) qs.set('difficulty', String(difficulty))
    if (technique) qs.set('technique', technique)
    return `/library/explore?${qs.toString()}`
  }, [search, genre, difficulty, technique])

  const data = useApi<{
    pieces: DiscoveryPiece[]
    filters: { genres: string[]; techniques: string[] }
    level: string
    note: string
  }>(query)

  const piece = data.data?.pieces.find((p) => p.id === selected) ?? null

  const addToLibrary = async (p: DiscoveryPiece) => {
    try {
      const res = await post<{ song: { id: string; title: string } }>('/songs', {
        title: p.title,
        artist: p.credit,
        genre: p.genre,
        songKey: p.key,
        bpm: p.bpm,
        difficulty: p.difficulty,
        difficultySource: 'estimate',
        status: 'want',
        chords: p.chords,
        progression: p.progression,
        techniques: p.techniques,
        tuning: defaultInstrument?.tuning,
        notes: `${p.notes}\n\nFonte: ${p.era}. Dificuldade estimada pelo FretFlow.`,
        sourceUrl: p.links?.[0]?.url ?? null,
      })
      toast(`«${res.song.title}» adicionada à tua biblioteca.`, 'success')
      data.reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Explorar</h1>
          <p>
            Descoberta por género, dificuldade e técnica. Catálogo limitado a domínio público e exercícios originais —
            com indicação explícita de licença e de estimativas.
          </p>
        </div>
        <div className="page-head-actions">
          <Link className="btn" to="/learn"><Icon name="book" size={15} /> Teoria</Link>
          <Link className="btn" to="/improvise"><Icon name="sparkles" size={15} /> Improvisar</Link>
        </div>
      </div>

      <Card>
        <div className="row" style={{ gap: 8, marginBottom: 12 }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Icon name="search" size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--text-3)' }} />
            <input className="input" style={{ paddingLeft: 34 }} placeholder="Pesquisar peça, autor, acorde ou técnica"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" style={{ width: 'auto' }} value={genre ?? ''} onChange={(e) => setGenre(e.target.value || null)}>
            <option value="">Todos os géneros</option>
            {data.data?.filters.genres.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select className="select" style={{ width: 'auto' }} value={technique ?? ''} onChange={(e) => setTechnique(e.target.value || null)}>
            <option value="">Todas as técnicas</option>
            {data.data?.filters.techniques.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="tiny muted">Dificuldade:</span>
          {[1, 2, 3, 4, 5].map((d) => (
            <button key={d} className={`chip click ${difficulty === d ? 'active' : ''}`}
              onClick={() => setDifficulty(difficulty === d ? null : d)}>{d}</button>
          ))}
        </div>
      </Card>

      {data.loading && <Loading rows={3} />}

      {!data.loading && (data.data?.pieces.length ?? 0) === 0 && (
        <EmptyState icon="compass" title="Sem resultados" description="Ajusta a pesquisa ou os filtros de género e técnica." />
      )}

      <div className="grid two">
        {data.data?.pieces.map((p) => (
          <Card key={p.id} className="hover">
            <div className="row between" style={{ marginBottom: 6 }}>
              <div>
                <h3 style={{ fontSize: '1rem' }}>{p.title}</h3>
                <div className="tiny muted">{p.credit} · {p.era}</div>
              </div>
              <span className="chip">#{p.difficulty}</span>
            </div>
            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <span className="chip accent">{p.genre}</span>
              <span className="chip">{p.key}</span>
              {p.bpm && <span className="chip">{p.bpm} BPM</span>}
              {p.inLibrary && <span className="chip ok">na biblioteca</span>}
            </div>
            <p className="muted-2" style={{ fontSize: '0.88rem' }}>{p.notes}</p>
            {p.progression && (
              <div className="tiny mono" style={{ color: 'var(--text-2)', marginBottom: 8 }}>{p.progression}</div>
            )}
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {p.chords.map((c) => (
                <Link key={c} to={`/chords/${encodeURIComponent(c)}`} className="chip click">{c}</Link>
              ))}
            </div>
            <div className="row" style={{ gap: 6, marginTop: 12 }}>
              <button className="btn primary sm" onClick={() => void addToLibrary(p)} disabled={p.inLibrary}>
                <Icon name="plus" size={13} /> {p.inLibrary ? 'Já na biblioteca' : 'Adicionar à biblioteca'}
              </button>
              <button className="btn sm" onClick={() => setSelected(p.id)}>Detalhes</button>
              {p.links?.[0] && (
                <a className="btn sm ghost" href={p.links[0].url} target="_blank" rel="noreferrer noopener">
                  <Icon name="link" size={13} /> {p.links[0].label}
                </a>
              )}
            </div>
            <div className="tiny muted" style={{ marginTop: 8 }}>Licença: {p.license}</div>
          </Card>
        ))}
      </div>

      {piece && (
        <Card>
          <CardTitle title={piece.title} action={<button className="btn sm ghost" onClick={() => setSelected(null)}>
            <Icon name="close" size={14} />
          </button>} />
          <div className="grid two">
            <div className="stack" style={{ gap: 6 }}>
              <div className="tiny muted">{piece.credit} · {piece.era}</div>
              <div className="tiny">{piece.progression}</div>
              <div className="tiny muted">Técnicas: {piece.techniques.join(', ')}</div>
              <div className="tiny muted">Dificuldade estimada: {piece.difficulty}/5 (estimativa FretFlow, não confirmada por fonte externa)</div>
            </div>
            <InfoNote>{piece.notes}</InfoNote>
          </div>
        </Card>
      )}

      <InfoNote>
        {data.data?.note ?? ''} As ligações levam apenas a pesquisas e fontes legítimas (IMSLP para domínio público).
        Nenhuma obra protegida é reproduzida.
      </InfoNote>
    </div>
  )
}

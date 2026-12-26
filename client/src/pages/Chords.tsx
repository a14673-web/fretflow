import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { put } from '../lib/api'
import { Card, EmptyState, Loading, InfoNote } from '../components/ui'
import { ChordDiagram } from '../components/ChordDiagram'
import { Icon } from '../components/Icons'
import { resumeAudio, strumChord } from '../lib/audio'
import type { Chord } from '../lib/types'

const QUALITY_LABEL: Record<string, string> = {
  major: 'Maiores', minor: 'Menores', dom7: 'Sétima', maj7: 'Sétima maior', min7: 'Menor com sétima',
  dim: 'Diminutos', dim7: 'Diminutos com sétima', aug: 'Aumentados', sus2: 'Suspensos 2', sus4: 'Suspensos 4',
  six: 'Sextas', min6: 'Menores com sexta', nine: 'Nonas', m7b5: 'Meio-diminutos', five: 'Power chords',
}

export function ChordsPage() {
  const { toast } = useApp()
  const [params, setParams] = useSearchParams()
  const [limit, setLimit] = useState(36)
  const search = params.get('search') ?? ''
  const category = params.get('category')
  const root = params.get('root')
  const favorite = params.get('favorite') === 'true'
  const status = params.get('status')

  const query = useMemo(() => {
    const qs = new URLSearchParams()
    if (search) qs.set('search', search)
    if (category) qs.set('category', category)
    if (root) qs.set('root', root)
    if (favorite) qs.set('favorite', 'true')
    if (status) qs.set('status', status)
    qs.set('limit', String(limit))
    return `/chords?${qs.toString()}`
  }, [search, category, root, favorite, status, limit])

  const data = useApi<{ chords: Chord[]; total: number }>(query)
  const facets = useApi<{ categories: { category: string; n: number }[]; roots: { root: string; n: number }[]; counts: { favorites: number; mastered: number; practicing: number; total: number } }>('/chords/facets')

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (!value) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
    setLimit(36)
  }

  const play = async (chord: Chord) => {
    await resumeAudio()
    const pos = chord.positions[0]
    if (!pos) return
    const midis = pos.notes
      .map((n) => n)
      .filter(Boolean)
    // notas reais já calculadas no servidor; convertemos para MIDI tocável
    const { noteToMidi } = await import('@shared/music.mjs')
    strumChord(midis.map((n) => noteToMidi(n as string)), 0.045, 2)
  }

  const toggle = async (chord: Chord, field: 'isFavorite' | 'status') => {
    try {
      const body = field === 'isFavorite'
        ? { isFavorite: !chord.is_favorite }
        : { status: chord.user_status === 'mastered' ? 'none' : 'mastered' }
      await put(`/chords/${encodeURIComponent(chord.id)}/state`, body)
      data.reload()
      facets.reload()
      toast('Estado do acorde guardado.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Acordes</h1>
          <p>
            Catálogo gerado e validado nota a nota: cada diagrama é verificado contra a fórmula teórica do acorde.
          </p>
        </div>
        <div className="page-head-actions">
          <span className="chip">{facets.data?.counts.total ?? 0} acordes</span>
          <span className="chip accent"><Icon name="starFill" size={12} /> {facets.data?.counts.favorites ?? 0} favoritos</span>
          <span className="chip ok">{facets.data?.counts.mastered ?? 0} dominados</span>
        </div>
      </div>

      <Card>
        <div className="row" style={{ gap: 8, marginBottom: 12 }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Icon name="search" size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--text-3)' }} />
            <input className="input" style={{ paddingLeft: 34 }} placeholder="Pesquisar acorde (C, Am7, F#m, sus4…)"
              value={search} onChange={(e) => setParam('search', e.target.value)} />
          </div>
          <select className="select" style={{ width: 'auto' }} value={root ?? ''} onChange={(e) => setParam('root', e.target.value || null)}>
            <option value="">Todas as fundamentais</option>
            {facets.data?.roots.map((r) => <option key={r.root} value={r.root}>{r.root} ({r.n})</option>)}
          </select>
          <button className={`btn ${favorite ? 'primary' : ''}`} onClick={() => setParam('favorite', favorite ? null : 'true')}>
            <Icon name="starFill" size={14} /> Favoritos
          </button>
          <button className={`btn ${status === 'mastered' ? 'primary' : ''}`} onClick={() => setParam('status', status === 'mastered' ? null : 'mastered')}>
            <Icon name="check" size={14} /> Dominados
          </button>
        </div>

        <div className="row" style={{ gap: 6 }}>
          <button className={`chip click ${!category ? 'active' : ''}`} onClick={() => setParam('category', null)}>Todas as categorias</button>
          {facets.data?.categories.map((c) => (
            <button key={c.category} className={`chip click ${category === c.category ? 'active' : ''}`}
              onClick={() => setParam('category', c.category)}>{c.category} ({c.n})</button>
          ))}
        </div>
      </Card>

      {data.loading && <Loading rows={3} />}

      {!data.loading && (data.data?.chords.length ?? 0) === 0 && (
        <EmptyState icon="grid" title="Nenhum acorde encontrado" description="Ajusta a pesquisa ou os filtros." />
      )}

      <div className="chord-grid">
        {data.data?.chords.map((chord) => (
          <div key={chord.id} className="chord-card">
            <div className="row between" style={{ marginBottom: 2 }}>
              <Link to={`/chords/${encodeURIComponent(chord.id)}`} style={{ fontWeight: 650, fontSize: '1rem' }}>
                {chord.name}
              </Link>
              <div className="row" style={{ gap: 2 }}>
                <button className="btn ghost icon" style={{ width: 26, height: 26 }} onClick={() => void play(chord)} title="Ouvir">
                  <Icon name="play" size={13} />
                </button>
                <button className="btn ghost icon" style={{ width: 26, height: 26 }} onClick={() => void toggle(chord, 'isFavorite')} title="Favorito">
                  <Icon name={chord.is_favorite ? 'starFill' : 'star'} size={13}
                    style={{ color: chord.is_favorite ? 'var(--accent)' : undefined }} />
                </button>
              </div>
            </div>
            <div className="tiny muted" style={{ marginBottom: 4 }}>{QUALITY_LABEL[chord.quality] ?? chord.family}</div>
            <div style={{ display: 'grid', placeItems: 'center' }}>
              {chord.positions[0] && <ChordDiagram position={chord.positions[0]} size={128} />}
            </div>
            <div className="row between" style={{ marginTop: 4 }}>
              <span className="tiny muted">{chord.notes.join(' ')}</span>
              {chord.user_status === 'mastered'
                ? <span className="chip ok tiny">dominado</span>
                : <button className="chip click tiny" onClick={() => void toggle(chord, 'status')}>marcar</button>}
            </div>
          </div>
        ))}
      </div>

      {(data.data?.chords.length ?? 0) < (data.data?.total ?? 0) && (
        <button className="btn" onClick={() => setLimit((l) => l + 36)}>Carregar mais</button>
      )}

      <InfoNote>
        Os diagramas mostram cordas abafadas (×) e soltas (○). A dificuldade de cada acorde é derivada da posição mais fácil
        do catálogo. Marcar como «dominado» é uma decisão tua — o FretFlow nunca assume domínio por consulta.
      </InfoNote>
    </div>
  )
}

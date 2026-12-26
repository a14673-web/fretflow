import { useEffect, useMemo, useState } from 'react'
import { get, post } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Cover, KindPill, DifficultyPill } from './discovery'
import { Field, InfoNote } from './ui'

type Artist = { slug: string; name: string; genres: string[]; era?: string; country?: string; songCount?: number; recognized?: boolean }
type Work = { id: string; title: string; artist: string; artistSlug: string | null; kind: string; year: number | null; difficulty?: { level: number | null; label: string } | null }

/**
 * Passo 1.º: escrever → 2.º ver resultados reais → 3.º selecionar.
 * Se não houver correspondência, o utilizador pode guardar um registo manual,
 * que fica marcado como tal (nunca é apresentado como reconhecido).
 */
export function ArtistPicker({ onAdded }: { onAdded?: () => void }) {
  const { toast } = useApp()
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<Artist[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    if (!term.trim()) { setResults([]); return }
    setLoading(true)
    const t = window.setTimeout(() => {
      get<{ artists: Artist[] }>(`/discover/artists?q=${encodeURIComponent(term.trim())}&track=1`)
        .then((r) => { if (alive) setResults(r.artists) })
        .catch(() => { if (alive) setResults([]) })
        .finally(() => { if (alive) setLoading(false) })
    }, 250)
    return () => { alive = false; window.clearTimeout(t) }
  }, [term])

  const add = async (payload: { slug?: string; name?: string }) => {
    setBusy(true)
    try {
      await post('/me/artists', { ...payload, origin: 'profile' })
      toast(payload.slug ? 'Artista adicionado — reconhecido no catálogo.' : 'Artista guardado como registo manual.', 'success')
      setTerm('')
      setResults([])
      onAdded?.()
    } catch (err) { toast(errorMessage(err), 'error') } finally { setBusy(false) }
  }

  const exact = useMemo(
    () => results.some((r) => r.name.toLowerCase() === term.trim().toLowerCase()),
    [results, term],
  )

  return (
    <div className="search-input-wrap">
      <Field label="Adicionar artista" hint="Escreve e escolhe um resultado do catálogo.">
        <input
          className="input" value={term} onChange={(e) => setTerm(e.target.value)}
          placeholder="Ex.: Pink Floyd, Metallica, Tárrega…"
        />
      </Field>
      {term.trim() && (
        <div className="autocomplete">
          {loading && <div className="autocomplete-item"><span className="meta">A pesquisar…</span></div>}
          {!loading && results.map((a) => (
            <div key={a.slug} className="autocomplete-item" onClick={() => void add({ slug: a.slug })}>
              <Cover title={a.name} size={34} radius={17} />
              <div style={{ minWidth: 0 }}>
                <div className="name">{a.name}</div>
                <div className="meta">{(a.genres ?? []).join(' · ')}{a.songCount ? ` · ${a.songCount} obras` : ''}</div>
              </div>
              <span className="pill pill-lib" style={{ marginLeft: 'auto' }}>reconhecido</span>
            </div>
          ))}
          {!loading && !exact && (
            <div className="autocomplete-item" onClick={() => void add({ name: term.trim() })}>
              <span className="pill" style={{ marginRight: 8 }}>manual</span>
              <div>
                <div className="name">Guardar «{term.trim()}» sem reconhecer</div>
                <div className="meta">Fica marcado como registo manual — não entra nas recomendações do catálogo.</div>
              </div>
            </div>
          )}
          {!loading && !results.length && exact && null}
        </div>
      )}
    </div>
  )
}

export function WorkPicker({ onAdded }: { onAdded?: (song: unknown) => void }) {
  const { toast } = useApp()
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<Work[]>([])
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('want')

  useEffect(() => {
    let alive = true
    if (!term.trim()) { setResults([]); return }
    setLoading(true)
    const t = window.setTimeout(() => {
      get<{ works: Work[] }>(`/discover/works?q=${encodeURIComponent(term.trim())}&limit=12`)
        .then((r) => { if (alive) setResults(r.works) })
        .catch(() => { if (alive) setResults([]) })
        .finally(() => { if (alive) setLoading(false) })
    }, 250)
    return () => { alive = false; window.clearTimeout(t) }
  }, [term])

  const add = async (work: Work) => {
    try {
      const res = await post<{ song: unknown }>('/songs', { catalogSongId: work.id, status })
      toast(`«${work.title}» adicionada à biblioteca.`, 'success')
      setTerm('')
      setResults([])
      onAdded?.(res.song)
    } catch (err) { toast(errorMessage(err), 'error') }
  }

  return (
    <div>
      <Field label="Pesquisar no catálogo" hint="Escolhe um resultado: a obra fica ligada ao registo real.">
        <input
          className="input" value={term} onChange={(e) => setTerm(e.target.value)}
          placeholder="Ex.: Wish You Were Here, Smoke on the Water…"
        />
      </Field>
      <div className="row" style={{ gap: 6, marginBottom: 10 }}>
        {[['want', 'Quero aprender'], ['learning', 'Estou a aprender'], ['known', 'Já sei tocar']].map(([v, label]) => (
          <button key={v} className={`tab-chip ${status === v ? 'active' : ''}`} onClick={() => setStatus(v)}>{label}</button>
        ))}
      </div>
      {loading && <div className="tiny muted">A pesquisar…</div>}
      {results.length > 0 && (
        <div className="autocomplete" style={{ position: 'static', marginBottom: 8 }}>
          {results.map((w) => (
            <div key={w.id} className="autocomplete-item" onClick={() => void add(w)}>
              <Cover title={w.title} size={34} radius={8} kind={w.kind} />
              <div style={{ minWidth: 0 }}>
                <div className="name">{w.title}</div>
                <div className="meta">{w.artist}{w.year ? ` · ${w.year}` : ''}</div>
              </div>
              <div className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                <KindPill kind={w.kind} />
                <DifficultyPill difficulty={w.difficulty} />
              </div>
            </div>
          ))}
        </div>
      )}
      {term.trim() && !loading && !results.length && (
        <InfoNote>
          «{term.trim()}» não existe no catálogo. Fecha esta janela e usa <strong>«Registo manual»</strong> para
          a criar com os teus dados — fica identificada como manual.
        </InfoNote>
      )}
    </div>
  )
}

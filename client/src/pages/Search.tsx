import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { get } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Loading, InlineError, Card } from '../components/ui'
import { Cover, DifficultyPill, KindPill } from '../components/discovery'

type Group = { type: string; label: string; items: Record<string, any>[] }

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const initial = params.get('q') ?? ''
  const [term, setTerm] = useState(initial)
  const [query, setQuery] = useState(initial)
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useApp()

  // debounce da pesquisa
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(term.trim()), 260)
    return () => window.clearTimeout(t)
  }, [term])

  useEffect(() => {
    if (!query) { setGroups([]); return }
    let alive = true
    setLoading(true)
    setError(null)
    get<{ groups: Group[] }>(`/discover/search?q=${encodeURIComponent(query)}`)
      .then((res) => { if (alive) { setGroups(res.groups); setParams({ q: query }, { replace: true }) } })
      .catch((err) => { if (alive) setError(errorMessage(err)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const suggestions = useMemo(
    () => ['Nirvana', 'Pink Floyd', 'Smoke on the Water', 'Am', 'pentatónica', 'Batida 4/4'],
    [],
  )

  const followArtist = async (slug: string) => {
    try {
      const { post } = await import('../lib/api')
      await post('/me/artists', { slug, origin: 'search' })
      toast('Artista adicionado aos teus favoritos.', 'success')
    } catch (err) { toast(errorMessage(err), 'error') }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Pesquisar</h1>
          <p className="sub">Artistas, músicas, riffs, solos, acordes, escalas, ritmos e exercícios — resultados selecionáveis.</p>
        </div>
      </div>

      <div className="search-input-wrap">
        <input
          className="input" autoFocus placeholder="Escreve o nome de um artista, uma música, um acorde…"
          value={term} onChange={(e) => setTerm(e.target.value)}
          style={{ fontSize: '1rem', padding: '12px 14px' }}
        />
      </div>

      {!query && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="tiny muted">Experimenta:</span>
          {suggestions.map((s) => (
            <button key={s} className="tab-chip" onClick={() => { setTerm(s); setQuery(s) }}>{s}</button>
          ))}
        </div>
      )}

      {loading && <Loading rows={3} />}
      {error && <InlineError message={error} />}

      {!loading && query && !groups.length && !error && (
        <Card>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Nada encontrado para “{query}”.</div>
          <p className="muted" style={{ fontSize: '0.88rem', margin: 0 }}>
            O catálogo só inclui artistas e obras de referência e material original/de domínio público.
            Se a música não existir aqui, podes adicioná-la manualmente em «A Minha Música» — fica marcada
            como registo manual.
          </p>
        </Card>
      )}

      {groups.map((group) => (
        <Card key={group.type}>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 600 }}>{group.label}</div>
            <span className="tiny muted">{group.items.length}</span>
          </div>

          {group.type === 'artist' && (
            <div className="stack" style={{ gap: 8 }}>
              {group.items.map((a) => (
                <div key={a.slug} className="row between" style={{ gap: 10 }}>
                  <Link to={`/artists/${a.slug}`} className="row" style={{ gap: 10, textDecoration: 'none', color: 'inherit', minWidth: 0 }}>
                    <Cover title={a.name} size={40} radius={20} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.92rem', fontWeight: 500 }}>{a.name}</div>
                      <div className="tiny muted">{(a.genres ?? []).join(' · ')} {a.songCount ? `· ${a.songCount} obras` : ''}</div>
                    </div>
                  </Link>
                  <div className="row" style={{ gap: 6 }}>
                    {a.followed ? <span className="pill pill-lib">a seguir</span> : (
                      <button className="btn tiny" onClick={() => void followArtist(a.slug)}>Seguir</button>
                    )}
                    <Link to={`/artists/${a.slug}`} className="btn tiny">Abrir</Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(group.type === 'work') && (
            <div className="stack" style={{ gap: 8 }}>
              {group.items.map((w) => (
                <Link key={w.id} to={`/works/${w.id}`} className="row between" style={{ textDecoration: 'none', color: 'inherit', gap: 10 }}>
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <Cover title={w.title} size={40} radius={8} kind={w.kind} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.92rem', fontWeight: 500 }}>{w.title}</div>
                      <div className="tiny muted">{w.artist}{w.year ? ` · ${w.year}` : ''}</div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <KindPill kind={w.kind} />
                    <DifficultyPill difficulty={w.difficulty} />
                  </div>
                </Link>
              ))}
            </div>
          )}

          {(group.type === 'library' || group.type === 'chord' || group.type === 'scale' || group.type === 'rhythm' || group.type === 'exercise') && (
            <div className="stack" style={{ gap: 6 }}>
              {group.items.map((item) => (
                <Link key={item.id} to={item.href ?? '#'} className="row between" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span style={{ fontSize: '0.9rem' }}>{item.name ?? item.title}</span>
                  <span className="tiny muted">{item.status ?? item.category ?? group.label}</span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      ))}
    </div>
  )
}

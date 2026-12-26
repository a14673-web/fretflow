import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { get, post } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Loading, InlineError, Card } from '../components/ui'
import { Cover, DifficultyPill, KindPill } from '../components/discovery'

type Group = { type: string; label: string; items: Record<string, any>[] }

type Candidate = {
  kind: string
  mbWorkId: string | null
  mbRecordingId: string | null
  workId: string | null
  recordingId: string | null
  title: string
  artist: string | null
  year: number | null
  durationMs: number | null
  versionCount?: number
  match?: { total: number; titleScore: number; artistScore: number }
}

type CatalogResult = {
  cached: boolean
  ambiguous: boolean
  versions?: number
  margin: number
  best: Candidate | null
  candidates: Candidate[]
}

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const initial = params.get('q') ?? ''
  const [term, setTerm] = useState(initial)
  const [query, setQuery] = useState(initial)
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useApp()
  const [catalog, setCatalog] = useState<CatalogResult | null>(null)
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [catalogNote, setCatalogNote] = useState<string | null>(null)
  const [added, setAdded] = useState<Record<string, boolean>>({})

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

  // Identificação no catálogo musical externo. Vai mais devagar do que a pesquisa
  // interna porque a fonte tem limite de 1 pedido por segundo; o servidor guarda
  // em cache, por isso repetir a mesma pesquisa não gasta quota.
  useEffect(() => {
    if (!query || query.length < 3) { setCatalog(null); setCatalogNote(null); return }
    let alive = true
    const t = window.setTimeout(() => {
      setCatalogBusy(true)
      setCatalogNote(null)
      get<CatalogResult>(`/catalog/search?q=${encodeURIComponent(query)}`)
        .then((res) => { if (alive) setCatalog(res) })
        .catch((err: any) => {
          if (!alive) return
          setCatalog(null)
          if (err?.status === 503) setCatalogNote('A fonte musical está a abrandar pedidos. Tenta novamente dentro de instantes — os resultados ficam guardados.')
          else setCatalogNote('Não foi possível consultar o catálogo musical agora.')
        })
        .finally(() => { if (alive) setCatalogBusy(false) })
    }, 600)
    return () => { alive = false; window.clearTimeout(t) }
  }, [query])

  const addFromCatalog = async (c: Candidate) => {
    try {
      await post('/songs', {
        title: c.title,
        artist: c.artist ?? undefined,
        musicWorkMbid: c.mbWorkId ?? undefined,
        musicWorkId: c.workId ?? undefined,
        status: 'want',
      })
      setAdded((prev) => ({ ...prev, [c.mbRecordingId ?? c.title]: true }))
      toast(`«${c.title}» adicionada à tua biblioteca.`, 'success')
    } catch (err: any) {
      // 409 = já existe na biblioteca. Do ponto de vista do utilizador, está lá.
      if (err?.status === 409) {
        setAdded((prev) => ({ ...prev, [c.mbRecordingId ?? c.title]: true }))
        toast(`«${c.title}» já está na tua biblioteca.`, 'info')
        return
      }
      toast(errorMessage(err), 'error')
    }
  }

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

      {(catalogBusy || catalog || catalogNote) && query.length >= 3 && (
        <Card>
          <div className="row between" style={{ marginBottom: 8, gap: 10 }}>
            <div style={{ fontWeight: 600 }}>Catálogo musical</div>
            <span className="tiny muted">
              {catalog?.cached ? 'em cache' : catalogBusy ? 'a consultar…' : 'MusicBrainz'}
            </span>
          </div>

          {catalogNote && <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>{catalogNote}</p>}

          {catalog && !catalog.candidates.length && !catalogNote && (
            <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
              Sem resultados no catálogo musical para esta pesquisa.
            </p>
          )}

          {catalog && catalog.candidates.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              {catalog.candidates.slice(0, 5).map((c) => {
                const key = c.mbRecordingId ?? c.title
                return (
                  <div key={key} className="row between" style={{ gap: 10 }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <Cover title={c.title} size={40} radius={8} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.92rem', fontWeight: 500 }}>
                          {c.title}
                          {c.mbWorkId === catalog.best?.mbWorkId && catalog.best?.mbRecordingId === c.mbRecordingId && (
                            <span className="pill pill-lib" style={{ marginLeft: 8 }}>identificada</span>
                          )}
                        </div>
                        <div className="tiny muted">
                          {c.artist ?? 'artista desconhecido'}
                          {c.year ? ` · ${c.year}` : ''}
                          {c.durationMs ? ` · ${Math.round(c.durationMs / 1000 / 60)} min` : ''}
                          {(c.versionCount ?? 1) > 1 ? ` · ${c.versionCount} versões` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      {added[key] ? (
                        <span className="pill pill-lib">na biblioteca</span>
                      ) : (
                        <button className="btn tiny" onClick={() => void addFromCatalog(c)}>Adicionar</button>
                      )}
                    </div>
                  </div>
                )
              })}
              {catalog.ambiguous && (
                <p className="tiny muted" style={{ margin: 0 }}>
                  Há mais do que uma correspondência provável (margem {catalog.margin}). Confirma o artista antes de praticar.
                </p>
              )}
              {catalog.versions ? (
                <p className="tiny muted" style={{ margin: 0 }}>
                  {catalog.versions} versão(ões) da mesma obra.
                </p>
              ) : null}
              <p className="tiny muted" style={{ margin: 0 }}>
                Identificação por MusicBrainz (CC0). Só metadados: acordes e tablatura aparecem
                quando existir fonte legítima para a obra.
              </p>
            </div>
          )}
        </Card>
      )}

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

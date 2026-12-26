import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { get, post } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Loading, InlineError, Card, InfoNote } from '../components/ui'
import { Cover, KindPill } from '../components/discovery'

type Item = {
  type: 'recording' | 'artist' | 'album'
  provider: string
  mbid: string | null
  title: string
  artist?: string | null
  album?: string | null
  year?: number | null
  durationMs?: number | null
  coverUrl?: string | null
  variant?: string | null
  variantNote?: string | null
  primaryType?: string | null
  country?: string | null
  genres?: string[]
  isrcs?: string[]
  sources?: string[]
  editions?: { mbid: string; title: string; note: string | null; provider: string | null }[]
  score?: number
}

type UniversalResponse = {
  query: string
  recordings: Item[]
  artists: Item[]
  albums: Item[]
  counts: { recordings: number; artists: number; albums: number }
  providers: { id: string; ok: boolean; configured: boolean; cached: boolean; ms: number; error: string | null }[]
  partial: boolean
  notice: string | null
  attribution: string
}

type InternalGroup = { type: string; label: string; items: Record<string, any>[] }

const VARIANT_LABEL: Record<string, string> = {
  live: 'ao vivo',
  acoustic: 'acústica',
  instrumental: 'instrumental',
  demo: 'demo',
  remix: 'remix',
  cover: 'capa',
  original: 'original',
}

function formatDuration(ms?: number | null) {
  if (!ms || ms <= 0) return null
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Capa: a imagem da fonte fica por cima das iniciais geradas localmente.
 * Se a fonte não responder (ou o álbum não tiver capa), as iniciais continuam
 * visíveis — nunca aparece um quadrado vazio à espera de rede.
 */
function CoverArt({ item, size = 48 }: { item: Item; size?: number }) {
  const [broken, setBroken] = useState(false)
  const radius = item.type === 'artist' ? size / 2 : 8
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: '0 0 auto' }}>
      <Cover title={item.title} size={size} radius={radius} />
      {item.coverUrl && !broken && (
        <img
          src={item.coverUrl}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          onError={() => setBroken(true)}
          style={{ position: 'absolute', inset: 0, borderRadius: radius, objectFit: 'cover' }}
        />
      )}
    </div>
  )
}

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const initial = params.get('q') ?? ''
  const [term, setTerm] = useState(initial)
  const [query, setQuery] = useState(initial)
  const [universal, setUniversal] = useState<UniversalResponse | null>(null)
  const [groups, setGroups] = useState<InternalGroup[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [internalLoading, setInternalLoading] = useState(false)
  const [added, setAdded] = useState<Record<string, boolean>>({})
  const { toast } = useApp()
  const navigate = useNavigate()
  const lastQuery = useRef('')

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(term.trim()), 300)
    return () => window.clearTimeout(t)
  }, [term])

  // 1. Pesquisa universal (fontes externas): mais lenta, com cache no servidor.
  useEffect(() => {
    if (!query || query.length < 2) { setUniversal(null); setNote(null); return }
    let alive = true
    setBusy(true)
    setNote(null)
    lastQuery.current = query
    setParams({ q: query }, { replace: true })
    get<UniversalResponse>(`/search?q=${encodeURIComponent(query)}`)
      .then((res) => { if (alive && lastQuery.current === query) setUniversal(res) })
      .catch((err: any) => {
        if (!alive) return
        setUniversal(null)
        setNote(err?.status === 503
          ? 'As fontes musicais estão a abrandar pedidos. Tenta novamente dentro de instantes — os resultados ficam guardados.'
          : 'Não foi possível consultar as fontes musicais agora.')
      })
      .finally(() => { if (alive) setBusy(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  // 2. Pesquisa interna (biblioteca, acordes, ritmos, exercícios): rápida e local.
  useEffect(() => {
    if (!query) { setGroups([]); return }
    let alive = true
    setInternalLoading(true)
    get<{ groups: InternalGroup[] }>(`/discover/search?q=${encodeURIComponent(query)}`)
      .then((res) => { if (alive) setGroups(res.groups) })
      .catch(() => { if (alive) setGroups([]) })
      .finally(() => { if (alive) setInternalLoading(false) })
    return () => { alive = false }
  }, [query])

  // Marca o que já está na biblioteca antes de o utilizador clicar.
  useEffect(() => {
    const mbids = (universal?.recordings ?? []).map((r) => r.mbid).filter((m): m is string => Boolean(m))
    if (!mbids.length) return
    let alive = true
    get<{ mbids: string[] }>(`/songs/library-index?mbids=${mbids.join(',')}`)
      .then((res) => {
        if (!alive || !res.mbids?.length) return
        setAdded((prev) => ({ ...prev, ...Object.fromEntries(res.mbids.map((m) => [m, true])) }))
      })
      .catch(() => { /* sem pré-marcação: o botão continua disponível */ })
    return () => { alive = false }
  }, [universal])

  const suggestions = useMemo(
    () => ['Nirvana', 'Pink Floyd', 'Queen', 'The Beatles', 'Caetano Veloso', 'Bach'],
    [],
  )

  const addRecording = async (item: Item) => {
    try {
      await post('/songs', {
        title: item.title,
        artist: item.artist ?? undefined,
        musicRecordingMbid: item.mbid ?? undefined,
        sourceUrl: item.mbid ? `https://musicbrainz.org/recording/${item.mbid}` : undefined,
        status: 'want',
      })
      setAdded((prev) => ({ ...prev, [item.mbid ?? item.title]: true }))
      toast(`«${item.title}» adicionada à tua biblioteca.`, 'success')
    } catch (err: any) {
      if (err?.status === 409) {
        setAdded((prev) => ({ ...prev, [item.mbid ?? item.title]: true }))
        toast(`«${item.title}» já está na tua biblioteca.`, 'info')
        return
      }
      toast(errorMessage(err), 'error')
    }
  }

  const searchFor = (text: string) => { setTerm(text); setQuery(text) }

  const empty = query && !busy && !internalLoading && !note &&
    universal && !universal.counts.recordings && !universal.counts.artists && !universal.counts.albums && !groups.length

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <h1>Pesquisar</h1>
          <p className="sub">
            Qualquer música, artista ou álbum. Escolhe nos resultados — nunca é texto livre.
          </p>
        </div>
      </div>

      <div className="search-input-wrap">
        <input
          className="input" autoFocus
          placeholder="Nome de uma música, artista ou álbum…"
          value={term} onChange={(e) => setTerm(e.target.value)}
          style={{ fontSize: '1rem', padding: '12px 14px' }}
        />
      </div>

      {!query && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="tiny muted">Experimenta:</span>
          {suggestions.map((s) => (
            <button key={s} className="tab-chip" onClick={() => searchFor(s)}>{s}</button>
          ))}
        </div>
      )}

      {busy && <Loading rows={2} />}
      {note && <InfoNote>{note}</InfoNote>}

      {universal && (
        <>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {universal.providers.map((p) => (
              <span key={p.id} className={`pill ${p.ok ? 'pill-lib' : 'pill-muted'}`}
                title={p.error ?? `${p.ms} ms`}>
                {p.id}{p.configured ? (p.ok ? (p.cached ? ' · cache' : ' · ok') : ' · falhou') : ' · não configurada'}
              </span>
            ))}
            {universal.partial && <span className="tiny muted">{universal.notice}</span>}
          </div>

          {universal.counts.artists > 0 && (
            <Card>
              <div className="row between" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 600 }}>Artistas</div>
                <span className="tiny muted">{universal.counts.artists}</span>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                {universal.artists.map((a) => (
                  <div key={`${a.provider}:${a.mbid ?? a.title}`} className="row between" style={{ gap: 10 }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <CoverArt item={a} size={44} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.94rem', fontWeight: 500 }}>{a.title}</div>
                        <div className="tiny muted">
                          {[a.country, (a.genres ?? []).slice(0, 2).join(' · '), a.provider].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>
                    <button className="btn tiny" onClick={() => searchFor(a.title)}>Ver músicas</button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {universal.counts.albums > 0 && (
            <Card>
              <div className="row between" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 600 }}>Álbuns</div>
                <span className="tiny muted">{universal.counts.albums}</span>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                {universal.albums.map((al) => (
                  <div key={`${al.provider}:${al.mbid ?? al.title}`} className="row between" style={{ gap: 10 }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <CoverArt item={al} size={44} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.94rem', fontWeight: 500 }}>{al.title}</div>
                        <div className="tiny muted">
                          {[al.artist, al.year, al.primaryType, al.provider].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>
                    <button className="btn tiny" onClick={() => searchFor(`${al.artist ?? ''} ${al.title}`.trim())}>
                      Ver faixas
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {universal.counts.recordings > 0 && (
            <Card>
              <div className="row between" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 600 }}>Gravações e versões</div>
                <span className="tiny muted">{universal.counts.recordings}</span>
              </div>
              <div className="stack" style={{ gap: 10 }}>
                {universal.recordings.map((r) => {
                  const key = r.mbid ?? r.title
                  const duration = formatDuration(r.durationMs)
                  return (
                    <div key={`${r.provider}:${key}`} className="row between" style={{ gap: 10 }}>
                      <div className="row" style={{ gap: 10, minWidth: 0 }}>
                        <CoverArt item={r} size={44} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.94rem', fontWeight: 500 }}>
                            {r.title}
                            {r.variant && r.variant !== 'original' && (
                              <span className="pill pill-muted" style={{ marginLeft: 8 }}>
                                {VARIANT_LABEL[r.variant] ?? r.variant}
                              </span>
                            )}
                            {r.variantNote === 'remaster' && (
                              <span className="tiny muted" style={{ marginLeft: 6 }}>remaster</span>
                            )}
                          </div>
                          <div className="tiny muted">
                            {[r.artist, r.album, r.year, duration].filter(Boolean).join(' · ')}
                          </div>
                          {(r.editions?.length ?? 0) > 0 && (
                            <div className="tiny muted" style={{ opacity: 0.85 }}>
                              também: {(r.editions ?? []).map((e) => e.title).join(' · ')}
                            </div>
                          )}
                          <div className="tiny muted" style={{ opacity: 0.7 }}>
                            {r.mbid ? `MBID ${r.mbid.slice(0, 8)}…` : r.provider}
                            {(r.sources?.length ?? 0) > 1 ? ` · ${r.sources?.join(' + ')}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        {added[key] ? (
                          <span className="pill pill-lib">na biblioteca</span>
                        ) : (
                          <button className="btn tiny" onClick={() => void addRecording(r)}>Adicionar</button>
                        )}
                        {r.mbid && (
                          <button className="btn tiny" onClick={() => navigate(`/recordings/${r.mbid}`)}>Abrir</button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
              <p className="tiny muted" style={{ margin: '10px 0 0' }}>{universal.attribution}</p>
            </Card>
          )}

          {empty && (
            <Card>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Nada encontrado para “{query}”.</div>
              <p className="muted" style={{ fontSize: '0.88rem', margin: 0 }}>
                Nenhuma fonte devolveu resultados. Confirma o nome ou tenta só o artista.
              </p>
            </Card>
          )}
        </>
      )}

      {groups.length > 0 && (
        <Card>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 600 }}>No FretFlow</div>
            <span className="tiny muted">biblioteca, acordes, ritmos e exercícios</span>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            {groups.flatMap((g) => g.items.slice(0, 4).map((item) => (
              <button
                key={`${g.type}:${item.id ?? item.slug ?? item.name}`}
                className="row between"
                style={{ background: 'none', border: 0, color: 'inherit', padding: '4px 0', cursor: item.href ? 'pointer' : 'default' }}
                onClick={() => item.href && navigate(item.href)}
              >
                <span className="row" style={{ gap: 8 }}>
                  <KindPill kind={g.type === 'work' ? item.kind : undefined} />
                  <span style={{ fontSize: '0.9rem' }}>{item.name ?? item.title}</span>
                </span>
                <span className="tiny muted">{g.label}</span>
              </button>
            )))}
          </div>
        </Card>
      )}
    </div>
  )
}

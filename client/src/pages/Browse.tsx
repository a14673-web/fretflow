import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useApi } from '../lib/store'
import { Loading, InlineError, Card } from '../components/ui'
import { WorkCard, Cover, MediaRow } from '../components/discovery'

type Work = {
  id: string; title: string; artist: string; artistSlug: string | null; kind: string
  year: number | null; genres: string[]; techniques: string[]; difficulty?: { level: number | null; label: string } | null
  inLibrary?: boolean; publicDomain?: boolean; hasTab?: boolean
}

const TITLES: Record<string, { title: string; sub: string; kind: string }> = {
  riffs: { title: 'Riffs', sub: 'Excerto curto, resultado rápido. Tablatura só quando é legal e verificável.', kind: 'riff' },
  solos: { title: 'Solos e estudos', sub: 'Do estudo clássico ao exercício original, com tablatura e reprodução.', kind: 'solo' },
  songs: { title: 'Músicas completas', sub: 'Canções para aprender do início ao fim.', kind: 'song' },
  all: { title: 'Tudo', sub: 'Músicas, riffs e solos do catálogo.', kind: '' },
}

export function BrowsePage({ kind: kindProp }: { kind?: string }) {
  const params = useParams()
  const kind = kindProp ?? params.kind ?? 'all'
  const meta = TITLES[kind] ?? TITLES.all
  const [term, setTerm] = useState('')
  const [genre, setGenre] = useState<string | null>(null)

  const path = useMemo(() => {
    const qs = new URLSearchParams()
    if (meta.kind) qs.set('kind', meta.kind)
    if (term.trim()) qs.set('q', term.trim())
    if (genre) qs.set('genre', genre)
    qs.set('limit', '200')
    return `/discover/works?${qs.toString()}`
  }, [meta.kind, term, genre])

  const { data, loading, error } = useApi<{ total: number; works: Work[] }>(path)
  const works = data?.works ?? []
  const genres = useMemo(() => {
    const set = new Map<string, number>()
    for (const w of works) for (const g of w.genres ?? []) set.set(g, (set.get(g) ?? 0) + 1)
    return [...set.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([g]) => g)
  }, [works])

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>{meta.title}</h1>
          <p className="sub">{meta.sub}</p>
        </div>
        <span className="pill">{data?.total ?? 0} obras</span>
      </div>

      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <input
          className="input" placeholder="Filtrar por título ou artista…"
          value={term} onChange={(e) => setTerm(e.target.value)} style={{ maxWidth: 320 }}
        />
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className={`tab-chip ${!genre ? 'active' : ''}`} onClick={() => setGenre(null)}>Todos</button>
          {genres.map((g) => (
            <button key={g} className={`tab-chip ${genre === g ? 'active' : ''}`} onClick={() => setGenre(g === genre ? null : g)}>{g}</button>
          ))}
        </div>
      </div>

      {loading && !data && <Loading rows={4} />}
      {error && <InlineError message={error} />}

      {!loading && !works.length && !error && (
        <Card><p className="muted" style={{ margin: 0 }}>Sem resultados para estes filtros.</p></Card>
      )}

      <div className="collection-grid">
        {works.map((w) => (
          <WorkCard key={w.id} work={{ ...w, inLibrary: Boolean(w.inLibrary) }} size={132} />
        ))}
      </div>
    </div>
  )
}

export function CollectionsPage() {
  const { data, loading, error } = useApi<{ collections: { id: string; name: string; description: string; count: number; preview: Work[] }[] }>('/discover/collections')
  if (loading && !data) return <Loading rows={3} />
  if (error) return <InlineError message={error} />

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="page-head">
        <div>
          <h1>Coleções</h1>
          <p className="sub">Listas editoriais e coleções que se ajustam ao que segues e aprendes.</p>
        </div>
      </div>
      {(data?.collections ?? []).map((c) => (
        <MediaRow key={c.id} title={c.name} subtitle={`${c.count} obras · ${c.description}`} href={`/collections/${c.id}`}>
          {c.preview.map((w) => <WorkCard key={`${c.id}-${w.id}`} work={w} />)}
        </MediaRow>
      ))}
    </div>
  )
}

export function CollectionPage() {
  const { id = '' } = useParams()
  const { data, loading, error } = useApi<{ collection: { id: string; name: string; description: string }; works: Work[] }>(`/discover/collections/${encodeURIComponent(id)}`)
  if (loading && !data) return <Loading rows={3} />
  if (error) return <InlineError message={error} />
  if (!data) return null

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>{data.collection.name}</h1>
          <p className="sub">{data.collection.description}</p>
        </div>
        <span className="pill">{data.works.length} obras</span>
      </div>
      <div className="collection-grid">
        {data.works.map((w) => (
          <WorkCard key={w.id} work={{ ...w, inLibrary: Boolean(w.inLibrary) }} size={132} />
        ))}
      </div>
    </div>
  )
}

/** Hub de descoberta: artistas + coleções + géneros. */
export function DiscoverPage() {
  const feed = useApi<{ sections: any[]; profile: { followedArtists: { slug: string; name: string }[] } }>('/feed')
  const collections = useApi<{ collections: { id: string; name: string; description: string; count: number; preview: Work[] }[] }>('/discover/collections')
  if (feed.loading && !feed.data) return <Loading rows={4} />
  if (feed.error) return <InlineError message={feed.error} />

  const similarSection = feed.data?.sections.find((s) => s.id === 'similar-artists')
  const artistSection = feed.data?.sections.find((s) => s.id === 'from-your-artists')

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="page-head">
        <div>
          <h1>Explorar</h1>
          <p className="sub">Artistas, riffs, solos, coleções e ritmos — organizados por tipo de aprendizagem.</p>
        </div>
      </div>

      <div className="collection-grid">
        {[
          { to: '/songs-catalog', name: 'Músicas completas', desc: 'Canções do princípio ao fim' },
          { to: '/riffs', name: 'Riffs', desc: 'Excerto curto, resultado rápido' },
          { to: '/solos', name: 'Solos e estudos', desc: 'Com tablatura quando disponível' },
          { to: '/rhythms', name: 'Ritmos', desc: 'Padrões com setas e reprodução' },
          { to: '/chords', name: 'Acordes', desc: '181 acordes com diagramas' },
          { to: '/collections', name: 'Coleções', desc: 'Listas editoriais e pessoais' },
        ].map((c) => (
          <Link key={c.to} to={c.to} className="collection-card">
            <Cover title={c.name} size={52} radius={10} />
            <div>
              <div className="name">{c.name}</div>
              <div className="desc">{c.desc}</div>
            </div>
          </Link>
        ))}
      </div>

      {similarSection && (
        <MediaRow title={similarSection.title} subtitle={similarSection.subtitle}>
          {similarSection.items.map((a: any) => (
            <Link key={a.slug} to={`/artists/${a.slug}`} className="media-card artist-card">
              <div className="artist-avatar"><Cover title={a.name} size={150} radius={75} /></div>
              <div className="media-card-body center">
                <div className="media-title">{a.name}</div>
                <div className="media-sub">{(a.genres ?? []).slice(0, 2).join(' · ')}</div>
              </div>
            </Link>
          ))}
        </MediaRow>
      )}

      {artistSection && (
        <MediaRow title={artistSection.title} subtitle={artistSection.subtitle} href={artistSection.href}>
          {artistSection.items.map((w: any) => <WorkCard key={w.id} work={w} />)}
        </MediaRow>
      )}

      {(collections.data?.collections ?? []).slice(0, 6).map((c) => (
        <MediaRow key={c.id} title={c.name} subtitle={`${c.count} obras`} href={`/collections/${c.id}`}>
          {c.preview.map((w) => <WorkCard key={`${c.id}-${w.id}`} work={w} />)}
        </MediaRow>
      ))}
    </div>
  )
}

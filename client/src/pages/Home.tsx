import { Link } from 'react-router-dom'
import { useApi, useApp } from '../lib/store'
import { Loading, InlineError, EmptyState } from '../components/ui'
import { WorkCard, ArtistCard, MediaRow, Cover, RhythmStrip, type WorkCardData } from '../components/discovery'
import { relativeTime } from '../lib/format'

type FeedItem = WorkCardData & { slug?: string; name?: string; description?: string; count?: number; genres?: string[]; href?: string }
type Section = { id: string; title: string; subtitle?: string | null; layout: 'row' | 'artist-row' | 'collection-grid'; href?: string; items: FeedItem[] }
type Feed = {
  profile: { level: string; genres: string[]; followedArtists: { slug: string | null; name: string; recognized: boolean }[] }
  hasSignal: boolean
  emptyState: { title: string; body: string; action: { label: string; href: string } } | null
  stats: { library: number; learning: number; followed: number; lastSession: { started_at: string; duration_seconds: number } | null; catalogWorks: number }
  sections: Section[]
}

const LEVEL_PT: Record<string, string> = {
  beginner: 'principiante', elementary: 'elementar', intermediate: 'intermédio', advanced: 'avançado',
}

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return 'Boa madrugada'
  if (h < 12) return 'Bom dia'
  if (h < 20) return 'Boa tarde'
  return 'Boa noite'
}

export function HomePage() {
  const { profile } = useApp()
  const feed = useApi<Feed>('/feed')

  if (feed.loading && !feed.data) return <Loading rows={5} />
  if (feed.error) return <InlineError message={feed.error} />
  if (!feed.data) return null
  const data = feed.data

  return (
    <div className="stack" style={{ gap: 0 }}>
      <div className="hero">
        <h1>{greeting()}, {profile?.display_name || 'guitarrista'}</h1>
        <p>
          {data.hasSignal
            ? 'Música escolhida pelos teus gostos, pelo teu nível e pelo que já tocas. Tudo com a razão à vista.'
            : 'Começa por escolher artistas e adicionar músicas — a partir daí o FretFlow deixa de ser um catálogo genérico.'}
        </p>
        <div className="hero-stats">
          <div className="hero-stat"><b>{data.stats.followed}</b><span>artistas</span></div>
          <div className="hero-stat"><b>{data.stats.library}</b><span>na biblioteca</span></div>
          <div className="hero-stat"><b>{data.stats.learning}</b><span>a aprender</span></div>
          <div className="hero-stat"><b>{LEVEL_PT[data.profile.level] ?? data.profile.level}</b><span>nível</span></div>
          {data.stats.lastSession && (
            <div className="hero-stat">
              <b>{Math.round(data.stats.lastSession.duration_seconds / 60)} min</b>
              <span>última sessão · {relativeTime(data.stats.lastSession.started_at)}</span>
            </div>
          )}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <Link to="/search" className="btn primary"><span aria-hidden>⌕</span> Pesquisar música ou artista</Link>
          <Link to="/rhythms" className="btn">Ritmos</Link>
          <Link to="/tools" className="btn">Afinador e metrónomo</Link>
        </div>
      </div>

      {data.emptyState && (
        <div className="card" style={{ marginBottom: 26 }}>
          <div className="row between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{data.emptyState.title}</div>
              <div className="muted" style={{ fontSize: '0.88rem' }}>{data.emptyState.body}</div>
            </div>
            <Link to={data.emptyState.action.href} className="btn primary">{data.emptyState.action.label}</Link>
          </div>
        </div>
      )}

      {data.sections.map((section) => {
        if (!section.items.length) return null

        if (section.layout === 'artist-row') {
          return (
            <MediaRow key={section.id} title={section.title} subtitle={section.subtitle}>
              {section.items.map((item) => (
                <ArtistCard key={item.slug} artist={{ slug: item.slug!, name: item.name!, genres: item.genres, era: item.reason ?? undefined, songCount: (item as any).songCount }} />
              ))}
            </MediaRow>
          )
        }

        if (section.layout === 'collection-grid') {
          return (
            <section className="media-section" key={section.id}>
              <header className="media-section-head">
                <div>
                  <h2 className="media-section-title">{section.title}</h2>
                  {section.subtitle && <p className="media-section-sub">{section.subtitle}</p>}
                </div>
              </header>
              <div className="collection-grid">
                {section.items.map((item) => (
                  <Link key={item.id} to={item.href ?? `/collections/${item.id}`} className="collection-card">
                    <Cover title={item.name ?? item.title} size={52} radius={10} />
                    <div style={{ minWidth: 0 }}>
                      <div className="name">{item.name}</div>
                      <div className="desc">{item.count} obras · {item.description}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )
        }

        return (
          <MediaRow key={section.id} title={section.title} subtitle={section.subtitle} href={section.href}>
            {section.items.map((item) => (
              item.kind === 'rhythm'
                ? (
                  <Link key={item.id} to={item.href ?? `/rhythms?p=${item.id}`} className="media-card">
                    <div className="card" style={{ padding: 12, height: 168, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <div className="media-title" style={{ fontSize: '0.86rem' }}>{item.title}</div>
                      {Array.isArray(item.pattern) && <RhythmStrip pattern={item.pattern as string[][]} />}
                      <div className="media-sub">{item.artist}</div>
                    </div>
                  </Link>
                )
                : <WorkCard key={`${section.id}-${item.id}`} work={item} />
            ))}
          </MediaRow>
        )
      })}

      {!data.sections.length && (
        <EmptyState title="Sem sugestões ainda" description="Segue artistas ou adiciona músicas para receberes recomendações justificadas." />
      )}
    </div>
  )
}

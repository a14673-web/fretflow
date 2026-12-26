import { useParams, Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useApi, useApp, errorMessage } from '../lib/store'
import { post, del } from '../lib/api'
import { Loading, InlineError, Card, CardTitle } from '../components/ui'
import { Cover, WorkCard, MediaRow, ArtistCard } from '../components/discovery'

type Work = {
  id: string; title: string; kind: string; year: number | null; techniques: string[]
  difficulty?: { level: number; label: string } | null
  inLibrary?: { songId: string; status: string } | null
}

type ArtistData = {
  artist: { slug: string; name: string; country: string; era: string; genres: string[]; styles: string[]; about: string; followed: boolean; songCount: number; publicDomain: boolean }
  works: Work[]
  riffs: Work[]
  solos: Work[]
  related: { slug: string; name: string; genres: string[]; era: string; followed: boolean }[]
  techniques: string[]
}

export function ArtistPage() {
  const { slug = '' } = useParams()
  const { toast } = useApp()
  const { data, loading, error, reload } = useApi<ArtistData>(`/discover/artists/${encodeURIComponent(slug)}`)
  const [busy, setBusy] = useState(false)
  const [followed, setFollowed] = useState<boolean | null>(null)

  useEffect(() => { setFollowed(null) }, [slug])
  if (loading && !data) return <Loading rows={4} />
  if (error) return <InlineError message={error} />
  if (!data) return null
  const { artist } = data
  const isFollowed = followed ?? artist.followed

  const toggleFollow = async () => {
    setBusy(true)
    try {
      if (isFollowed) {
        const list = await fetch('/api/me/artists', { credentials: 'same-origin' }).then((r) => r.json())
        const entry = (list.artists as { id: string; slug: string | null }[]).find((a) => a.slug === artist.slug)
        if (entry) await del(`/me/artists/${entry.id}`)
        setFollowed(false)
        toast(`Deixaste de seguir ${artist.name}.`, 'success')
      } else {
        await post('/me/artists', { slug: artist.slug, origin: 'artist-page' })
        setFollowed(true)
        toast(`Segues ${artist.name}. As recomendações vão refletir isso.`, 'success')
      }
      reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally { setBusy(false) }
  }

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="work-hero" style={{ alignItems: 'center' }}>
        <Cover title={artist.name} size={148} radius={74} />
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.1em' }}>Artista</div>
          <h1 style={{ fontSize: '2rem', margin: '2px 0 6px' }}>{artist.name}</h1>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {artist.genres.map((g) => <span key={g} className="pill">{g}</span>)}
            {artist.country && <span className="pill">{artist.country}</span>}
            {artist.era && <span className="pill">{artist.era}</span>}
            {artist.publicDomain && <span className="pill pill-pd">domínio público</span>}
          </div>
          <p className="muted" style={{ margin: '0 0 14px', maxWidth: '62ch', fontSize: '0.92rem' }}>{artist.about}</p>
          <div className="row" style={{ gap: 8 }}>
            <button className={`btn ${isFollowed ? '' : 'primary'}`} onClick={() => void toggleFollow()} disabled={busy}>
              {isFollowed ? 'A seguir' : 'Seguir artista'}
            </button>
            <Link to={`/search?q=${encodeURIComponent(artist.name)}`} className="btn">Pesquisar conteúdo</Link>
          </div>
        </div>
      </div>

      {data.works.length ? (
        <MediaRow title="Obras no catálogo" subtitle={`${data.works.length} músicas, riffs e estudos`}>
          {data.works.map((w) => (
            <WorkCard key={w.id} work={{ ...w, artist: artist.name, artistSlug: artist.slug, inLibrary: Boolean(w.inLibrary) }} />
          ))}
        </MediaRow>
      ) : null}

      {data.riffs.length > 0 && (
        <MediaRow title="Riffs" subtitle="Excerto curto para começar">
          {data.riffs.map((w) => <WorkCard key={w.id} work={{ ...w, artist: artist.name, artistSlug: artist.slug }} />)}
        </MediaRow>
      )}

      {data.solos.length > 0 && (
        <MediaRow title="Solos e estudos">
          {data.solos.map((w) => <WorkCard key={w.id} work={{ ...w, artist: artist.name, artistSlug: artist.slug }} />)}
        </MediaRow>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
        <Card>
          <CardTitle title="Estilos e técnicas" />
          <div className="stack" style={{ gap: 10 }}>
            <div>
              <div className="tiny muted" style={{ marginBottom: 6 }}>Estilo</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {artist.styles.map((s) => <span key={s} className="pill">{s}</span>)}
              </div>
            </div>
            <div>
              <div className="tiny muted" style={{ marginBottom: 6 }}>Técnicas que aparecem nas obras</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {data.techniques.map((t) => <span key={t} className="pill">{t}</span>)}
              </div>
            </div>
          </div>
        </Card>

        {data.related.length > 0 && (
          <Card>
            <CardTitle title="Semelhantes" />
            <div className="stack" style={{ gap: 8 }}>
              {data.related.map((r) => (
                <Link key={r.slug} to={`/artists/${r.slug}`} className="row between" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div className="row" style={{ gap: 10 }}>
                    <Cover title={r.name} size={38} radius={19} />
                    <div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>{r.name}</div>
                      <div className="tiny muted">{r.genres.slice(0, 2).join(' · ')}</div>
                    </div>
                  </div>
                  {r.followed && <span className="pill pill-lib">a seguir</span>}
                </Link>
              ))}
            </div>
          </Card>
        )}
      </div>

      <div className="tiny muted">
        Os dados musicais (acordes, tablatura, BPM, capotraste) só aparecem quando são verificáveis.
        O FretFlow não inventa informação sobre obras protegidas.
      </div>
    </div>
  )
}

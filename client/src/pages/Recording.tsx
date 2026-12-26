import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { get, post } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Card, InlineError, InfoNote, Loading } from '../components/ui'
import { Cover } from '../components/discovery'

type Rec = {
  mbid: string
  title: string
  artist: string | null
  artist_mbid: string | null
  album_title: string | null
  album_year: number | null
  album_cover: string | null
  coverUrl: string | null
  duration_ms: number | null
  first_release_year: number | null
  isrcs: string[]
  variant: string | null
  variant_note?: string | null
  disambiguation: string | null
  work_mbid: string | null
  work_title: string | null
}

type Run = {
  status: 'identified' | 'searching' | 'available' | 'partial' | 'unavailable' | 'error'
  found: Record<string, any>
  missing: string[]
  steps: { name: string; status: string; detail: string | null; at: string }[]
  routed?: { target: string; available: boolean; provider: string | null; reason: string | null }[]
  evidence?: Record<string, string>
  updated_at?: string
  finished_at?: string | null
}

type Payload = {
  recording: Rec
  versions: { mbid: string; title: string; variant: string | null; duration_ms: number | null; first_release_year: number | null }[]
  discovery: Run | null
  providers: { id: string; label: string; provides: string[]; available: boolean; reason: string | null; license: string }[]
}

const STATUS_LABEL: Record<string, string> = {
  identified: 'Música identificada',
  searching: 'A procurar informação musical',
  available: 'Conteúdo disponível',
  partial: 'Conteúdo parcialmente disponível',
  unavailable: 'Conteúdo indisponível',
  error: 'Falhou a procura',
}

const TARGET_LABEL: Record<string, string> = {
  year: 'Ano',
  durationSec: 'Duração',
  album: 'Álbum',
  isrc: 'ISRC',
  cover: 'Capa',
  meter: 'Compasso',
  chordsLicense: 'Licença dos acordes',
  key: 'Tonalidade',
  chords: 'Acordes',
  rhythm: 'Ritmo',
  structure: 'Estrutura',
  tablature: 'Tablatura',
  score: 'Partitura',
  audio: 'Áudio',
  bpm: 'Andamento (BPM)',
}

const VARIANT_LABEL: Record<string, string> = {
  live: 'ao vivo',
  acoustic: 'acústica',
  instrumental: 'instrumental',
  demo: 'demo',
  remix: 'remix',
  cover: 'capa',
  original: 'original',
}

function minutes(ms?: number | null) {
  if (!ms) return null
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function RecordingPage() {
  const { mbid = '' } = useParams()
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [searching, setSearching] = useState(false)
  const [coverBroken, setCoverBroken] = useState(false)
  const { toast } = useApp()
  const navigate = useNavigate()

  const load = useCallback(() => {
    setBusy(true)
    setError(null)
    get<Payload>(`/discovery/recordings/${mbid}`)
      .then(setData)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setBusy(false))
  }, [mbid])

  useEffect(() => { load() }, [load])

  const runDiscovery = async (force = false) => {
    setSearching(true)
    try {
      const res = await post<{ discovery: Run }>(`/discovery/recordings/${mbid}`, { force })
      setData((prev) => (prev ? { ...prev, discovery: res.discovery } : prev))
      toast('Procura concluída.', 'success')
    } catch (err: any) {
      if (err?.status === 503) toast('As fontes estão a abrandar. Tenta dentro de instantes.', 'info')
      else toast(errorMessage(err), 'error')
    } finally { setSearching(false) }
  }

  const addToLibrary = async () => {
    if (!data) return
    try {
      await post('/songs', {
        title: data.recording.title,
        artist: data.recording.artist ?? undefined,
        musicRecordingMbid: data.recording.mbid,
        sourceUrl: `https://musicbrainz.org/recording/${data.recording.mbid}`,
        status: 'want',
      })
      toast('Adicionada à tua biblioteca.', 'success')
      navigate('/music')
    } catch (err: any) {
      if (err?.status === 409) { toast('Já está na tua biblioteca.', 'info'); return }
      toast(errorMessage(err), 'error')
    }
  }

  if (busy && !data) return <Loading rows={4} />
  if (error) return <InlineError message={error} />
  if (!data) return null

  const { recording: rec } = data
  const run = data.discovery
  const status = searching ? 'searching' : run?.status ?? 'identified'
  const routed = run?.routed ?? []
  const foundEntries = Object.entries(run?.found ?? {}).filter(([, v]) => v !== null && v !== undefined)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: 132, height: 132, flex: '0 0 auto' }}>
          <Cover title={rec.title} size={132} radius={12} />
          {rec.coverUrl && !coverBroken && (
            <img src={rec.coverUrl} alt="" width={132} height={132} onError={() => setCoverBroken(true)}
              style={{ position: 'absolute', inset: 0, borderRadius: 12, objectFit: 'cover' }} />
          )}
        </div>
        <div className="stack" style={{ gap: 6, flex: 1, minWidth: 240 }}>
          <h1 style={{ margin: 0 }}>{rec.title}</h1>
          <div className="muted" style={{ fontSize: '0.95rem' }}>
            {[rec.artist, rec.album_title, rec.first_release_year ?? rec.album_year, minutes(rec.duration_ms)]
              .filter(Boolean).join(' · ')}
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            <span className="pill pill-lib">{STATUS_LABEL[status] ?? status}</span>
            {rec.variant && rec.variant !== 'original' && (
              <span className="pill pill-muted">{VARIANT_LABEL[rec.variant] ?? rec.variant}</span>
            )}
            {rec.disambiguation && <span className="pill pill-muted">{rec.disambiguation}</span>}
          </div>
          <div className="tiny muted" style={{ marginTop: 4 }}>
            Identificação: MBID {rec.mbid}
            {rec.isrcs?.length ? ` · ISRC ${rec.isrcs[0]}` : ''}
            {rec.work_mbid ? ' · obra ligada' : ''}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <button className="btn primary" onClick={() => void runDiscovery(Boolean(run))} disabled={searching}>
              {searching ? 'A procurar…' : run ? 'Procurar de novo' : 'Procurar informação musical'}
            </button>
            <button className="btn" onClick={() => void addToLibrary()}>Adicionar à biblioteca</button>
            {rec.artist && (
              <Link className="btn" to={`/search?q=${encodeURIComponent(rec.artist)}`}>Ver mais deste artista</Link>
            )}
          </div>
        </div>
      </div>

      {searching && <InfoNote>A procurar nas fontes disponíveis. Podes continuar a usar a app.</InfoNote>}

      {run && (
        <Card>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 600 }}>Informação musical</div>
            <span className="tiny muted">{STATUS_LABEL[run.status] ?? run.status}</span>
          </div>

          {foundEntries.length > 0 ? (
            <div className="stack" style={{ gap: 6, marginBottom: 12 }}>
              {foundEntries.map(([key, value]) => (
                <div key={key} className="row between" style={{ gap: 10 }}>
                  <span style={{ fontSize: '0.9rem' }}>{TARGET_LABEL[key] ?? key}</span>
                  <span className="tiny muted" style={{ textAlign: 'right' }}>
                    {key === 'album' && value === true && rec.album_title
                      ? rec.album_title
                      : typeof value === 'boolean' ? 'sim' : typeof value === 'object' ? JSON.stringify(value) : String(value)}
                    {run.evidence?.[key] ? ` · ${run.evidence[key]}` : ''}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ fontSize: '0.88rem', marginTop: 0 }}>
              Ainda não há dados musicais guardados para esta gravação.
            </p>
          )}

          {routed.length > 0 && (
            <>
              <div className="tiny muted" style={{ marginBottom: 6 }}>O que falta e quem pode fornecer</div>
              <div className="stack" style={{ gap: 6 }}>
                {routed.map((r) => (
                  <div key={r.target} className="row between" style={{ gap: 10 }}>
                    <span style={{ fontSize: '0.9rem' }}>{TARGET_LABEL[r.target] ?? r.target}</span>
                    <span className={`pill ${r.available ? 'pill-lib' : 'pill-muted'}`} title={r.reason ?? ''}>
                      {r.available ? r.provider : 'sem fonte integrada'}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          <details style={{ marginTop: 12 }}>
            <summary className="tiny muted" style={{ cursor: 'pointer' }}>Como foi feito</summary>
            <div className="stack" style={{ gap: 4, marginTop: 8 }}>
              {(run.steps ?? []).map((s, i) => (
                <div key={`${s.name}-${i}`} className="tiny muted">
                  <strong style={{ color: 'var(--text)' }}>{s.name}</strong> · {s.status}
                  {s.detail ? ` · ${s.detail}` : ''}
                </div>
              ))}
            </div>
          </details>
        </Card>
      )}

      <Card>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Versões e edições</div>
        {data.versions.length === 0 ? (
          <p className="muted" style={{ fontSize: '0.88rem', margin: 0 }}>
            Sem outras versões guardadas deste álbum. Uma versão ao vivo ou acústica aparece como
            registo próprio — nunca é confundida com esta.
          </p>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            {data.versions.map((v) => (
              <Link key={v.mbid} to={`/recordings/${v.mbid}`} className="row between"
                style={{ textDecoration: 'none', color: 'inherit' }}>
                <span style={{ fontSize: '0.9rem' }}>
                  {v.title}
                  {v.variant && v.variant !== 'original' ? ` · ${VARIANT_LABEL[v.variant] ?? v.variant}` : ''}
                </span>
                <span className="tiny muted">{[v.first_release_year, minutes(v.duration_ms)].filter(Boolean).join(' · ')}</span>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Fontes de conteúdo</div>
        <div className="stack" style={{ gap: 6 }}>
          {data.providers.map((p) => (
            <div key={p.id} className="row between" style={{ gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.9rem' }}>{p.label}</div>
                <div className="tiny muted">{p.provides.map((t) => TARGET_LABEL[t] ?? t).join(' · ')} · {p.license}</div>
              </div>
              <span className={`pill ${p.available ? 'pill-lib' : 'pill-muted'}`} title={p.reason ?? ''}>
                {p.available ? 'disponível' : 'não integrada'}
              </span>
            </div>
          ))}
        </div>
        {data.providers.some((p) => !p.available) && (
          <p className="tiny muted" style={{ marginBottom: 0 }}>
            As fontes não integradas são mostradas com o motivo, em vez de fingir que não existem.
          </p>
        )}
      </Card>
    </div>
  )
}

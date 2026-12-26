import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { post } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Icon } from './Icons'

/* ───────────────────────────────────────── capas geradas localmente ──
   Não usamos imagens externas (CSP 'self'): cada obra/artista recebe uma capa
   determinística a partir do nome, com inicial(is) e paleta estável. */
const PALETTES: [string, string][] = [
  ['#3b2f5c', '#c98b3a'], ['#1f3b4d', '#4fd1c5'], ['#4a2436', '#e2728a'],
  ['#26324a', '#7aa2f7'], ['#3d2a1f', '#e0a458'], ['#1e3b2f', '#63c98b'],
  ['#402036', '#b07bd4'], ['#2c3540', '#9fb1c4'],
]

function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function Cover({
  title, subtitle, size = 168, kind = 'song', radius = 14,
}: { title: string; subtitle?: string | null; size?: number; kind?: string; radius?: number }) {
  const [a, b] = PALETTES[hash(title) % PALETTES.length]
  const initials = useMemo(() => {
    const clean = title.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/)
    if (clean.length === 1) return clean[0].slice(0, 2).toUpperCase()
    return (clean[0][0] + clean[clean.length - 1][0]).toUpperCase()
  }, [title])
  const rot = (hash(title) % 40) - 20
  return (
    <div
      className="cover"
      style={{ width: size, height: size, borderRadius: radius }}
      aria-hidden
    >
      <div
        className="cover-bg"
        style={{ background: `linear-gradient(${120 + rot}deg, ${a} 0%, ${b} 130%)` }}
      />
      <div className="cover-rings" style={{ opacity: kind === 'riff' ? 0.28 : 0.16 }} />
      <span className="cover-initials" style={{ fontSize: size * 0.3 }}>{initials}</span>
      {kind !== 'song' && (
        <span className="cover-kind">{kind === 'riff' ? 'RIFF' : kind === 'solo' ? 'SOLO' : kind === 'rhythm' ? 'RITMO' : ''}</span>
      )}
      {subtitle ? <span className="cover-sub">{subtitle.slice(0, 22)}</span> : null}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────── etiquetas ── */
export function DifficultyPill({ difficulty, showUnknown = false }: { difficulty?: { level: number | null; label: string } | null; showUnknown?: boolean }) {
  if (!difficulty || difficulty.level == null) {
    if (!showUnknown) return null
    return <span className="pill pill-unknown" title="Faltam dados verificados para calcular a dificuldade">dif. por determinar</span>
  }
  const tone = difficulty.level <= 2 ? 'easy' : difficulty.level === 3 ? 'mid' : 'hard'
  return <span className={`pill pill-${tone}`}>dif. {difficulty.label.toLowerCase()}</span>
}

export function KindPill({ kind }: { kind?: string }) {
  if (!kind || kind === 'song') return null
  return <span className="pill pill-kind">{kind === 'riff' ? 'riff' : kind === 'solo' ? 'solo' : kind}</span>
}

/* ──────────────────────────────────────────────────────────── cartões ── */
export type WorkCardData = {
  id: string
  title: string
  artist?: string | null
  artistSlug?: string | null
  kind?: string
  year?: number | null
  reason?: string | null
  difficulty?: { level: number | null; label: string } | null
  inLibrary?: boolean | { songId: string; status: string } | null
  publicDomain?: boolean
  hasTab?: boolean
  pattern?: unknown
  href?: string
  inLibraryRaw?: boolean
}

export function WorkCard({ work, size = 168 }: { work: WorkCardData; size?: number }) {
  const href = work.href ?? `/works/${work.id}`
  return (
    <Link to={href} className="media-card">
      <Cover title={work.title} subtitle={work.year ? String(work.year) : null} size={size} kind={work.kind} />
      <div className="media-card-body">
        <div className="media-title" title={work.title}>{work.title}</div>
        <div className="media-sub">
          {work.artistSlug ? <Link to={`/artists/${work.artistSlug}`} className="media-artist" onClick={(e) => e.stopPropagation()}>{work.artist}</Link> : (work.artist ?? '—')}
        </div>
        <div className="media-pills">
          <KindPill kind={work.kind} />
          <DifficultyPill difficulty={work.difficulty} />
          {work.inLibrary && <span className="pill pill-lib">biblioteca</span>}
          {work.publicDomain && <span className="pill pill-pd">domínio público</span>}
        </div>
        {work.reason && <div className="media-reason">{work.reason}</div>}
      </div>
    </Link>
  )
}

export function ArtistCard({ artist }: { artist: { slug: string; name: string; genres?: string[]; era?: string; songCount?: number; reason?: string } }) {
  return (
    <Link to={`/artists/${artist.slug}`} className="media-card artist-card">
      <div className="artist-avatar">
        <Cover title={artist.name} size={150} radius={75} />
      </div>
      <div className="media-card-body center">
        <div className="media-title">{artist.name}</div>
        <div className="media-sub">{(artist.genres ?? []).slice(0, 2).join(' · ') || artist.era}</div>
        {artist.songCount ? <div className="media-reason">{artist.songCount} obras no catálogo</div> : null}
      </div>
    </Link>
  )
}

/* ──────────────────────────────────────────────────────────── secções ── */
export function MediaRow({
  title, subtitle, href, children, actions,
}: { title: string; subtitle?: string | null; href?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="media-section">
      <header className="media-section-head">
        <div>
          <h2 className="media-section-title">{title}</h2>
          {subtitle && <p className="media-section-sub">{subtitle}</p>}
        </div>
        <div className="row" style={{ gap: 8 }}>
          {actions}
          {href && <Link to={href} className="btn tiny">Ver tudo</Link>}
        </div>
      </header>
      <div className="media-row">{children}</div>
    </section>
  )
}

/* ───────────────────────────────────────────── adicionar à biblioteca ── */
export function AddToLibrary({
  workId, status = 'want', label = 'Adicionar à biblioteca', onDone, className = 'btn primary tiny',
}: { workId: string; status?: string; label?: string; onDone?: () => void; className?: string }) {
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  if (done) return <span className="pill pill-lib">na biblioteca</span>
  return (
    <button
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await post('/songs', { catalogSongId: workId, status })
          setDone(true)
          toast('Adicionada à tua biblioteca.', 'success')
          onDone?.()
        } catch (err) {
          toast(errorMessage(err), 'error')
        } finally { setBusy(false) }
      }}
    >
      <Icon name="plus" size={14} /> {busy ? 'A guardar…' : label}
    </button>
  )
}

/* ───────────────────────────────────────────────────── setas de ritmo ── */
const SYMBOL: Record<string, string> = { down: '↓', up: '↑', mute: 'X', p: 'p', i: 'i', m: 'm', a: 'a' }

export function RhythmStrip({
  pattern, accents, active = -1, large = false,
}: { pattern: (string | number)[][]; accents?: boolean[]; active?: number; large?: boolean }) {
  return (
    <div className={`rhythm-strip ${large ? 'large' : ''}`}>
      {pattern.map((step, i) => {
        const dir = String(step[0])
        const len = Number(step[1]) || 1
        const accent = accents?.[i]
        return (
          <span
            key={i}
            className={[
              'rhythm-step',
              dir === 'up' ? 'up' : dir === 'mute' ? 'mute' : dir === 'down' ? 'down' : 'finger',
              accent ? 'accent' : '',
              active === i ? 'active' : '',
            ].join(' ')}
            style={{ minWidth: large ? `${Math.max(22, len * 42)}px` : `${Math.max(16, len * 26)}px` }}
            title={`${{ down: 'Descer', up: 'Subir', mute: 'Abafado', p: 'Polegar (baixo)', i: 'Indicador', m: 'Médio', a: 'Anelar' }[dir] ?? dir} · ${len} tempo(s)`}
          >
            {SYMBOL[dir] ?? '↓'}
          </span>
        )
      })}
    </div>
  )
}

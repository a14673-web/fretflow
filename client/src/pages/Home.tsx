import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { put, post } from '../lib/api'
import { Card, CardTitle, EmptyState, Loading, Stat, InfoNote, Modal, Field, Pills } from '../components/ui'
import { Icon } from '../components/Icons'
import { Fretboard } from '../components/Fretboard'
import {
  formatDuration, relativeTime, SONG_STATUS_LABEL, LEVEL_LABEL, initials,
} from '../lib/format'
import type {
  ActivityEvent, Goal, PracticeSession, Profile, ProgressOverview, Recommendation, Song,
} from '../lib/types'

export function HomePage() {
  const { profile, setProfile, defaultInstrument, toast } = useApp()
  const navigate = useNavigate()
  const overview = useApi<ProgressOverview>('/progress/overview')
  const recs = useApi<{ ready: boolean; message: string | null; items: Recommendation[] }>('/recommendations')
  const learning = useApi<{ songs: Song[] }>('/songs?status=learning&sort=updated&limit=4')
  const favourites = useApi<{ songs: Song[] }>('/songs?favorite=true&sort=updated&limit=4')
  const sessions = useApi<{ sessions: PracticeSession[] }>('/practice/sessions?limit=4')
  const activity = useApi<{ activity: ActivityEvent[] }>('/progress/activity?limit=8')
  const goals = useApi<{ goals: Goal[] }>('/practice/goals')
  const [onboardingOpen, setOnboardingOpen] = useState(false)

  const activeGoals = (goals.data?.goals ?? []).filter((g) => g.status === 'active').slice(0, 3)
  const hasAnyData = (overview.data?.songs.total ?? 0) > 0

  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    if (hour < 6) return 'Boa madrugada'
    if (hour < 13) return 'Bom dia'
    if (hour < 20) return 'Boa tarde'
    return 'Boa noite'
  }, [])

  const name = profile?.display_name || 'guitarrista'

  return (
    <div className="stack fade-in" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>{greeting}, {name}</h1>
          <p>
            {hasAnyData
              ? 'Este é o teu painel, calculado a partir dos registos reais da tua prática.'
              : 'Bem-vindo ao teu FretFlow. Configura o perfil e adiciona a primeira música para começar.'}
          </p>
        </div>
        <div className="page-head-actions">
          <button className="btn" onClick={() => navigate('/tools?tab=tuner')}>
            <Icon name="tuner" size={16} /> Afinador
          </button>
          <button className="btn" onClick={() => navigate('/tools?tab=metronome')}>
            <Icon name="metronome" size={16} /> Metrónomo
          </button>
          <Link className="btn primary" to="/music?new=1"><Icon name="plus" size={16} /> Adicionar música</Link>
        </div>
      </div>

      {profile && !profile.onboarded && (
        <Card style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
          <div className="row between" style={{ gap: 14 }}>
            <div>
              <h3 style={{ marginBottom: 4 }}>Vamos configurar o teu perfil</h3>
              <p className="muted-2" style={{ fontSize: '0.88rem', margin: 0 }}>
                Nível, géneros favoritos, guitarra e objetivo diário. Sem isto as recomendações não têm base.
              </p>
            </div>
            <button className="btn primary" onClick={() => setOnboardingOpen(true)}>Configurar agora</button>
          </div>
        </Card>
      )}

      <div className="grid four">
        <Card className="tight">
          <Stat value={formatDuration(overview.data?.practice.week_seconds ?? 0)} label="Treino (7 dias)" />
        </Card>
        <Card className="tight">
          <Stat value={overview.data?.practice.streakDays ?? 0} label="Dias seguidos" hint="Sessões registadas" />
        </Card>
        <Card className="tight">
          <Stat value={overview.data?.songs.byStatus.learning ?? 0} label="A aprender" />
        </Card>
        <Card className="tight">
          <Stat value={overview.data?.songs.byStatus.known ?? 0} label="Dominadas" />
        </Card>
      </div>

      <div className="grid two">
        <Card>
          <CardTitle
            title="Continuar a aprender"
            action={<Link className="link" to="/music?status=learning">Ver todas</Link>}
          />
          {learning.loading && <Loading rows={2} />}
          {!learning.loading && (learning.data?.songs.length ?? 0) === 0 && (
            <EmptyState
              icon="library"
              title="Nada em aprendizagem"
              description="Marca uma música como «Estou a aprender» para a veres aqui e acompanhares as secções."
              action={<Link className="btn primary sm" to="/music">Abrir biblioteca</Link>}
            />
          )}
          <div className="list">
            {learning.data?.songs.map((song) => (
              <Link key={song.id} to={`/songs/${song.id}`} className="list-item">
                <div className="cover">{song.cover_url ? <img src={song.cover_url} alt="" /> : initials(song.title)}</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{song.title}</div>
                  <div className="sub">
                    {song.artist || 'Sem artista'} · {song.sections_mastered ?? 0}/{song.section_count ?? 0} secções dominadas
                  </div>
                </div>
                <span className="chip accent">A aprender</span>
              </Link>
            ))}
          </div>
        </Card>

        <Card>
          <CardTitle
            title="Sugestões para ti"
            action={<Link className="link" to="/explore">Explorar</Link>}
          />
          {recs.loading && <Loading rows={2} />}
          {!recs.loading && recs.data && !recs.data.ready && (
            <EmptyState
              icon="sparkles"
              title="Ainda sem dados suficientes"
              description={recs.data.message ?? 'Adiciona músicas e completa o perfil para receberes sugestões justificadas.'}
              action={<Link className="btn primary sm" to="/music">Adicionar música</Link>}
            />
          )}
          <div className="list">
            {recs.data?.items.slice(0, 4).map((item) => (
              <div key={item.key} className="list-item" style={{ alignItems: 'flex-start' }}>
                <div className="cover" style={{ fontSize: '1rem' }}>
                  <Icon name={item.kind === 'chord' ? 'grid' : item.kind === 'technique' ? 'tools' : item.kind === 'focus' ? 'timer' : 'music'} size={18} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="title">{item.title}</div>
                  <div className="sub">{item.subtitle}</div>
                  <div className="tiny muted" style={{ marginTop: 3 }}>{item.reason}</div>
                </div>
                {item.actions[0]?.href && (
                  <Link className="btn sm" to={item.actions[0].href}>Abrir</Link>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid two">
        <Card>
          <CardTitle title="Objetivos ativos" action={<Link className="link" to="/progress?tab=goals">Gerir</Link>} />
          {activeGoals.length === 0 && (
            <p className="muted" style={{ fontSize: '0.88rem' }}>
              Sem objetivos ativos. Cria um objetivo com métrica de minutos ou sessões para acompanhares o progresso automaticamente.
            </p>
          )}
          <div className="stack" style={{ gap: 12 }}>
            {activeGoals.map((goal) => {
              const target = goal.target_value ?? 0
              const pct = target ? Math.min(100, Math.round((goal.current_value / target) * 100)) : 0
              return (
                <div key={goal.id}>
                  <div className="row between" style={{ marginBottom: 4 }}>
                    <span style={{ fontSize: '0.9rem', fontWeight: 550 }}>{goal.title}</span>
                    <span className="tiny muted">
                      {goal.target_value ? `${Math.round(goal.current_value)}/${goal.target_value} ${goal.unit ?? ''}` : 'manual'}
                    </span>
                  </div>
                  <div className="bar-wrap"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
                </div>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardTitle title="Atividade recente" action={<Link className="link" to="/progress?tab=history">Histórico</Link>} />
          {activity.loading && <Loading rows={2} />}
          {activity.data?.activity.length === 0 && (
            <p className="muted" style={{ fontSize: '0.88rem' }}>Sem atividade registada. Tudo o que fizeres fica registado aqui.</p>
          )}
          <div className="list">
            {activity.data?.activity.slice(0, 6).map((ev) => (
              <div key={ev.id} className="list-item">
                <div className="badge-dot" style={{ background: 'var(--accent)' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.88rem' }}>{ev.label ?? ev.event_type}</div>
                  <div className="sub">{relativeTime(ev.created_at)}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid two">
        <Card>
          <CardTitle title="Favoritos" action={<Link className="link" to="/music?favorite=true">Ver todos</Link>} />
          {(favourites.data?.songs.length ?? 0) === 0 ? (
            <p className="muted" style={{ fontSize: '0.88rem' }}>Ainda não tens favoritos. Marca músicas com a estrela.</p>
          ) : (
            <div className="list">
              {favourites.data?.songs.map((song) => (
                <Link key={song.id} to={`/songs/${song.id}`} className="list-item">
                  <div className="cover">{initials(song.title)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="title">{song.title}</div>
                    <div className="sub">{song.artist || '—'} · {SONG_STATUS_LABEL[song.status]}</div>
                  </div>
                  <Icon name="starFill" size={15} style={{ color: 'var(--accent)' }} />
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardTitle title="Sessões recentes" action={<Link className="link" to="/progress?tab=sessions">Todas</Link>} />
          {(sessions.data?.sessions.length ?? 0) === 0 ? (
            <p className="muted" style={{ fontSize: '0.88rem' }}>
              Ainda não registaste sessões. Usa o temporizador em Ferramentas para registar o teu treino.
            </p>
          ) : (
            <div className="list">
              {sessions.data?.sessions.map((session) => (
                <div key={session.id} className="list-item">
                  <div className="cover"><Icon name="timer" size={17} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="title">{formatDuration(session.duration_seconds)}</div>
                    <div className="sub">{session.focus || 'Sessão de prática'} · {relativeTime(session.started_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle title="A tua guitarra" action={<Link className="link" to="/settings?tab=guitar">Configurar</Link>} />
        <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div className="row" style={{ gap: 8, marginBottom: 8 }}>
              <span className="chip accent">{defaultInstrument?.name ?? 'Sem instrumento'}</span>
              <span className="chip">{defaultInstrument?.string_count ?? 6} cordas</span>
              <span className="chip">{defaultInstrument?.fret_count ?? 12} casas</span>
            </div>
            <InfoNote>
              Afinação: {(defaultInstrument?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']).join(' · ')}.
              As ferramentas e os diagramas usam esta configuração.
            </InfoNote>
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <Fretboard
              tuning={defaultInstrument?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']}
              fretCount={Math.min(defaultInstrument?.fret_count ?? 12, 12)}
              height={150}
            />
          </div>
        </div>
      </Card>

      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        profile={profile}
        onSaved={(p) => { setProfile(p); toast('Perfil guardado na base de dados.', 'success') }}
      />
    </div>
  )
}

function OnboardingModal({
  open, onClose, profile, onSaved,
}: { open: boolean; onClose: () => void; profile: Profile | null; onSaved: (p: Profile) => void }) {
  const { toast } = useApp()
  const [level, setLevel] = useState(profile?.level ?? 'beginner')
  const [genres, setGenres] = useState<string[]>(profile?.favorite_genres ?? [])
  const [artists, setArtists] = useState((profile?.favorite_artists ?? []).join(', '))
  const [goal, setGoal] = useState(profile?.main_goal ?? '')
  const [minutes, setMinutes] = useState(profile?.daily_goal_minutes ?? 20)
  const [busy, setBusy] = useState(false)

  const GENRES = ['Rock', 'Pop', 'Blues', 'Folk', 'Metal', 'Jazz', 'Clássico', 'Flamenco', 'Funk', 'Indie']

  const save = async () => {
    setBusy(true)
    try {
      const res = await put<{ profile: Profile }>('/profile', {
        displayName: profile?.display_name ?? undefined,
        level,
        experienceMonths: profile?.experience_months ?? undefined,
        favoriteGenres: genres,
        favoriteArtists: artists.split(',').map((a) => a.trim()).filter(Boolean),
        mainGoal: goal,
        knownChords: profile?.known_chords ?? [],
        knownTechniques: profile?.known_techniques ?? [],
        struggles: profile?.struggles ?? [],
        dailyGoalMinutes: minutes,
        onboarded: true,
      })
      onSaved(res.profile)
      onClose()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configurar perfil"
      footer={(
        <>
          <button className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn primary" onClick={() => void save()} disabled={busy}>{busy ? 'A guardar…' : 'Guardar na base de dados'}</button>
        </>
      )}
    >
      <Field label="Nível de experiência">
        <Pills
          allowEmpty={false}
          value={level}
          onChange={(v) => v && setLevel(v)}
          options={(Object.keys(LEVEL_LABEL) as (keyof typeof LEVEL_LABEL)[]).map((k) => ({ value: k, label: LEVEL_LABEL[k] }))}
        />
      </Field>
      <Field label="Géneros favoritos" hint="Usados nas recomendações.">
        <div className="row" style={{ gap: 6 }}>
          {GENRES.map((g) => (
            <button
              key={g}
              className={`chip click ${genres.includes(g) ? 'active' : ''}`}
              onClick={() => setGenres((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]))}
            >
              {g}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Artistas favoritos" hint="Separa com vírgulas.">
        <input className="input" value={artists} onChange={(e) => setArtists(e.target.value)} placeholder="Ex.: Radiohead, Baden Powell" />
      </Field>
      <Field label="Objetivo principal">
        <input className="input" value={goal} onChange={(e) => setGoal(e.target.value)}
          placeholder="Ex.: tocar 3 músicas completas com mudanças limpas" />
      </Field>
      <Field label="Objetivo diário (minutos)">
        <input className="input" type="number" min={5} max={240} value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))} />
      </Field>
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { del, patch, post } from '../lib/api'
import { Card, CardTitle, EmptyState, Field, Loading, Modal, Confirm } from '../components/ui'
import { Icon } from '../components/Icons'
import { BarChart, LineChart, Ring } from '../components/Charts'
import {
  SONG_STATUS_LABEL, SECTION_STATUS_LABEL, formatDate, formatDateTime, formatDuration, relativeTime,
} from '../lib/format'
import type { ActivityEvent, Goal, PracticeSession, ProgressOverview, Skill, Song } from '../lib/types'

const TABS = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'goals', label: 'Objetivos' },
  { id: 'skills', label: 'Competências' },
  { id: 'sessions', label: 'Sessões' },
  { id: 'history', label: 'Histórico' },
] as const

export function ProgressPage() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<string>(params.get('tab') ?? 'overview')
  const overview = useApi<ProgressOverview>('/progress/overview')
  const goals = useApi<{ goals: Goal[] }>('/practice/goals')
  const skills = useApi<{ skills: Skill[] }>('/practice/skills')
  const sessions = useApi<{ sessions: PracticeSession[] }>('/practice/sessions?limit=40')
  const activity = useApi<{ activity: ActivityEvent[] }>('/progress/activity?limit=60')
  const songs = useApi<{ songs: Song[] }>('/songs?limit=200')

  const setTabWithParam = (id: string) => {
    setTab(id)
    setParams({ tab: id }, { replace: true })
  }

  const data = overview.data

  const dailySeries = (data?.daily ?? []).slice(-14).map((d) => ({
    label: new Date(d.day).toLocaleDateString('pt-PT', { day: '2-digit' }),
    value: Math.round(d.seconds / 60),
    hint: `${d.sessions} sessões`,
  }))

  const weeklySeries = (data?.weekly ?? []).map((w) => ({
    label: new Date(w.week).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' }),
    value: Math.round(w.seconds / 60),
  }))

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Progresso</h1>
          <p>Todos os números abaixo são calculados a partir das tuas sessões, músicas e objetivos guardados na base de dados.</p>
        </div>
      </div>

      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTabWithParam(t.id)}>{t.label}</button>
        ))}
      </div>

      {overview.loading && <Loading rows={3} />}

      {tab === 'overview' && data && (
        <>
          <div className="grid four">
            <Card className="tight"><div className="stat"><span className="value">{formatDuration(data.practice.total_seconds)}</span><span className="label">Tempo total</span></div></Card>
            <Card className="tight"><div className="stat"><span className="value">{data.practice.total_sessions}</span><span className="label">Sessões registadas</span></div></Card>
            <Card className="tight"><div className="stat"><span className="value">{data.practice.streakDays}</span><span className="label">Dias seguidos</span></div></Card>
            <Card className="tight"><div className="stat"><span className="value">{formatDuration(data.practice.avg_seconds)}</span><span className="label">Duração média</span></div></Card>
          </div>

          <div className="grid two">
            <Card>
              <CardTitle title="Últimos 14 dias" action={<span className="tiny muted">minutos por dia</span>} />
              {dailySeries.every((d) => d.value === 0)
                ? <EmptyState icon="chart" title="Sem prática registada" description="Regista sessões no temporizador para começares a ver evolução diária." />
                : <BarChart data={dailySeries} />}
            </Card>
            <Card>
              <CardTitle title="Evolução semanal" action={<span className="tiny muted">últimas 12 semanas</span>} />
              {weeklySeries.length === 0
                ? <EmptyState icon="chart" title="Sem semanas registadas" description="As semanas aparecem aqui à medida que registas sessões." />
                : <LineChart data={weeklySeries} />}
            </Card>
          </div>

          <div className="grid three">
            <Card>
              <CardTitle title="Músicas por estado" />
              <div className="stack" style={{ gap: 10 }}>
                {(Object.keys(SONG_STATUS_LABEL) as (keyof typeof SONG_STATUS_LABEL)[]).map((s) => {
                  const value = data.songs.byStatus[s] ?? 0
                  const pct = data.songs.total ? Math.round((value / data.songs.total) * 100) : 0
                  return (
                    <div key={s}>
                      <div className="row between tiny" style={{ marginBottom: 3 }}>
                        <span>{SONG_STATUS_LABEL[s]}</span><span className="muted">{value}</span>
                      </div>
                      <div className="bar-wrap"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
                    </div>
                  )
                })}
              </div>
            </Card>

            <Card>
              <CardTitle title="Secções" />
              <div className="row" style={{ gap: 16, justifyContent: 'center' }}>
                <Ring value={data.sections.mastered} total={data.sections.total || 1} label="dominadas" />
                <div className="stack" style={{ gap: 6 }}>
                  <div className="tiny muted">Total: {data.sections.total}</div>
                  <div className="tiny muted">Em curso: {data.sections.in_progress}</div>
                  <div className="tiny muted">Dominadas: {data.sections.mastered}</div>
                </div>
              </div>
            </Card>

            <Card>
              <CardTitle title="Objetivos" />
              <div className="stack" style={{ gap: 8 }}>
                <div className="row between"><span className="tiny muted">Ativos</span><strong>{data.goals.active ?? 0}</strong></div>
                <div className="row between"><span className="tiny muted">Concluídos</span><strong>{data.goals.completed ?? 0}</strong></div>
                <div className="row between"><span className="tiny muted">Em pausa</span><strong>{data.goals.paused ?? 0}</strong></div>
              </div>
            </Card>
          </div>

          <Card>
            <CardTitle title="Músicas mais praticadas" />
            {(data.topSongs.length ?? 0) === 0
              ? <p className="muted" style={{ fontSize: '0.9rem' }}>Ainda não registaste tempo em nenhuma música.</p>
              : (
                <div className="list">
                  {data.topSongs.map((song) => (
                    <div key={song.id} className="list-item">
                      <div className="cover"><Icon name="music" size={16} /></div>
                      <div style={{ flex: 1 }}>
                        <div className="title">{song.title}</div>
                        <div className="sub">{song.artist || '—'} · {SONG_STATUS_LABEL[song.status]}</div>
                      </div>
                      <span className="chip accent">{formatDuration(song.practice_seconds)}</span>
                    </div>
                  ))}
                </div>
              )}
          </Card>
        </>
      )}

      {tab === 'goals' && (
        <GoalsTab goals={goals.data?.goals ?? []} loading={goals.loading} reload={goals.reload} songs={songs.data?.songs ?? []} />
      )}

      {tab === 'skills' && (
        <SkillsTab skills={skills.data?.skills ?? []} loading={skills.loading} reload={skills.reload} />
      )}

      {tab === 'sessions' && (
        <SessionsTab
          sessions={sessions.data?.sessions ?? []}
          loading={sessions.loading}
          reload={() => { sessions.reload(); overview.reload(); goals.reload() }}
          songs={songs.data?.songs ?? []}
        />
      )}

      {tab === 'history' && (
        <Card>
          <CardTitle title="Histórico de atividade" action={<span className="tiny muted">eventos guardados</span>} />
          {activity.loading && <Loading rows={3} />}
          {(activity.data?.activity.length ?? 0) === 0 && (
            <p className="muted">Ainda sem atividade registada.</p>
          )}
          <div className="list">
            {activity.data?.activity.map((ev) => (
              <div key={ev.id} className="list-item">
                <span className="badge-dot" style={{ background: 'var(--accent)' }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.9rem' }}>{ev.label ?? ev.event_type}</div>
                  <div className="sub">{ev.event_type} · {formatDateTime(ev.created_at)}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function GoalsTab({
  goals, loading, reload, songs,
}: { goals: Goal[]; loading: boolean; reload: () => void; songs: Song[] }) {
  const { toast } = useApp()
  const [open, setOpen] = useState(false)
  const [deleteGoal, setDeleteGoal] = useState<Goal | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: '', description: '', category: 'technique', metric: 'manual', targetValue: '', unit: '', dueDate: '', songId: '',
  })

  const create = async () => {
    if (!form.title.trim()) { toast('Dá um título ao objetivo.', 'error'); return }
    setBusy(true)
    try {
      await post('/practice/goals', {
        title: form.title,
        description: form.description,
        category: form.category,
        metric: form.metric,
        targetValue: form.targetValue ? Number(form.targetValue) : null,
        unit: form.unit || (form.metric === 'minutes' ? 'min' : form.metric === 'sessions' ? 'sessões' : null),
        dueDate: form.dueDate || null,
        songId: form.songId || null,
      })
      setOpen(false)
      setForm({ title: '', description: '', category: 'technique', metric: 'manual', targetValue: '', unit: '', dueDate: '', songId: '' })
      reload()
      toast('Objetivo guardado.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const update = async (goal: Goal, body: Record<string, unknown>) => {
    try {
      await patch(`/practice/goals/${goal.id}`, body)
      reload()
      toast('Objetivo actualizado.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const remove = async () => {
    if (!deleteGoal) return
    setBusy(true)
    try {
      await del(`/practice/goals/${deleteGoal.id}`)
      setDeleteGoal(null)
      reload()
      toast('Objetivo removido.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="row between">
        <p className="muted" style={{ fontSize: '0.9rem', margin: 0 }}>
          Objetivos com métrica de minutos ou sessões progridem automaticamente quando registas treino.
        </p>
        <button className="btn primary" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> Novo objetivo</button>
      </div>

      {loading && <Loading rows={2} />}
      {!loading && goals.length === 0 && (
        <EmptyState icon="flag" title="Sem objetivos" description="Define metas concretas: aprender um solo, dominar pestanas, praticar 100 minutos por semana."
          action={<button className="btn primary" onClick={() => setOpen(true)}>Criar objetivo</button>} />
      )}

      <div className="grid two">
        {goals.map((goal) => {
          const target = goal.target_value ?? 0
          const pct = target ? Math.min(100, Math.round((goal.current_value / target) * 100)) : 0
          return (
            <Card key={goal.id}>
              <div className="row between" style={{ marginBottom: 6 }}>
                <h3 style={{ fontSize: '0.98rem' }}>{goal.title}</h3>
                <span className={`chip ${goal.status === 'completed' ? 'ok' : goal.status === 'active' ? 'accent' : ''}`}>
                  {goal.status === 'active' ? 'activo' : goal.status === 'completed' ? 'concluído' : goal.status === 'paused' ? 'em pausa' : 'arquivado'}
                </span>
              </div>
              {goal.description && <p className="tiny muted" style={{ marginBottom: 8 }}>{goal.description}</p>}
              <div className="row tiny muted" style={{ gap: 10, marginBottom: 8 }}>
                <span>{goal.category}</span>
                {goal.due_date && <span>até {formatDate(goal.due_date)}</span>}
                {goal.song_title && <span>música: {goal.song_title}</span>}
              </div>
              {goal.target_value ? (
                <>
                  <div className="bar-wrap"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
                  <div className="row between tiny muted" style={{ marginTop: 4 }}>
                    <span>{Math.round(goal.current_value)} / {goal.target_value} {goal.unit ?? ''}</span>
                    <span>{pct}%</span>
                  </div>
                </>
              ) : (
                <div className="tiny muted">Objetivo sem métrica — marca como concluído quando o alcançares.</div>
              )}
              <div className="row" style={{ gap: 6, marginTop: 10 }}>
                {goal.status !== 'completed' && (
                  <button className="btn sm" onClick={() => void update(goal, { status: 'completed' })}>
                    <Icon name="check" size={13} /> Concluir
                  </button>
                )}
                {goal.status === 'active' && (
                  <button className="btn sm ghost" onClick={() => void update(goal, { status: 'paused' })}>Pausar</button>
                )}
                {goal.status === 'paused' && (
                  <button className="btn sm ghost" onClick={() => void update(goal, { status: 'active' })}>Retomar</button>
                )}
                {goal.metric === 'manual' && goal.target_value ? (
                  <button className="btn sm ghost" onClick={() => void update(goal, { currentValue: Math.min(goal.target_value!, goal.current_value + 1) })}>+1</button>
                ) : null}
                <span className="spacer" />
                <button className="btn sm ghost" onClick={() => setDeleteGoal(goal)}><Icon name="trash" size={13} /></button>
              </div>
            </Card>
          )
        })}
      </div>

      <Modal
        open={open} onClose={() => setOpen(false)} title="Novo objetivo"
        footer={(
          <>
            <button className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn primary" onClick={() => void create()} disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</button>
          </>
        )}
      >
        <Field label="Título *"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Tocar o solo de «X» a 100 BPM" /></Field>
        <Field label="Descrição"><textarea className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <div className="form-grid">
          <Field label="Categoria">
            <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {['song', 'solo', 'chord', 'scale', 'technique', 'rhythm', 'time', 'theory'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Métrica">
            <select className="select" value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value })}>
              <option value="manual">Manual</option>
              <option value="minutes">Minutos praticados</option>
              <option value="sessions">Sessões</option>
              <option value="songs">Músicas</option>
            </select>
          </Field>
          <Field label="Valor alvo"><input className="input" type="number" value={form.targetValue} onChange={(e) => setForm({ ...form, targetValue: e.target.value })} /></Field>
          <Field label="Unidade"><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="min, sessões, músicas" /></Field>
          <Field label="Data limite"><input className="input" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
          <Field label="Música associada">
            <select className="select" value={form.songId} onChange={(e) => setForm({ ...form, songId: e.target.value })}>
              <option value="">Nenhuma</option>
              {songs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </Field>
        </div>
      </Modal>

      <Confirm
        open={Boolean(deleteGoal)} title="Eliminar objetivo" danger busy={busy}
        confirmLabel="Eliminar"
        message={`Vais eliminar o objetivo «${deleteGoal?.title}».`}
        onCancel={() => setDeleteGoal(null)} onConfirm={() => void remove()}
      />
    </div>
  )
}

function SkillsTab({ skills, loading, reload }: { skills: Skill[]; loading: boolean; reload: () => void }) {
  const { toast } = useApp()
  const [form, setForm] = useState({ name: '', kind: 'technique', status: 'consulted' })
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!form.name.trim()) return
    setBusy(true)
    try {
      await post('/practice/skills', form)
      setForm({ name: '', kind: form.kind, status: 'consulted' })
      reload()
      toast('Competência registada.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const update = async (skill: Skill, status: Skill['status']) => {
    try {
      await patch(`/practice/skills/${skill.id}`, { status })
      reload()
      toast('Estado actualizado.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack">
      <Card>
        <CardTitle title="Registar competência" />
        <div className="row" style={{ gap: 8 }}>
          <input className="input" style={{ flex: '1 1 200px' }} placeholder="Ex.: pestana, bendings, dedilhado, escala menor"
            value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className="select" style={{ width: 'auto' }} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {['chord', 'scale', 'rhythm', 'technique', 'theory'].map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <button className="btn primary" onClick={() => void add()} disabled={busy}><Icon name="plus" size={15} /> Adicionar</button>
        </div>
        <p className="tiny muted" style={{ marginTop: 8, marginBottom: 0 }}>
          Distinção importante: «consultado» significa apenas que viste o conteúdo. Só tu podes marcar como «em treino» ou «dominado».
        </p>
      </Card>

      {loading && <Loading rows={2} />}
      {!loading && skills.length === 0 && (
        <EmptyState icon="check" title="Sem competências registadas" description="Adiciona acordes, escalas, ritmos e técnicas para acompanhares o domínio real." />
      )}

      <Card>
        <CardTitle title={`Competências (${skills.length})`} />
        <div className="list">
          {skills.map((skill) => (
            <div key={skill.id} className="list-item">
              <div style={{ flex: 1 }}>
                <div className="title">{skill.name}</div>
                <div className="sub">
                  {skill.kind}
                  {skill.last_practiced_at ? ` · praticada ${relativeTime(skill.last_practiced_at)}` : ' · nunca praticada'}
                </div>
              </div>
              <div className="seg">
                {(['consulted', 'practicing', 'mastered'] as Skill['status'][]).map((s) => (
                  <button key={s} className={skill.status === s ? 'active' : ''} onClick={() => void update(skill, s)}>
                    {s === 'consulted' ? 'consultado' : s === 'practicing' ? 'em treino' : 'dominado'}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

function SessionsTab({
  sessions, loading, reload, songs,
}: { sessions: PracticeSession[]; loading: boolean; reload: () => void; songs: Song[] }) {
  const { toast } = useApp()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ minutes: '20', focus: '', notes: '', rating: '', songId: '' })

  const create = async () => {
    const minutes = Number(form.minutes)
    if (!minutes || minutes <= 0) { toast('Indica a duração em minutos.', 'error'); return }
    setBusy(true)
    try {
      await post('/practice/sessions', {
        durationSeconds: Math.round(minutes * 60),
        focus: form.focus || null,
        notes: form.notes || null,
        rating: form.rating ? Number(form.rating) : null,
        songIds: form.songId ? [form.songId] : [],
      })
      setOpen(false)
      setForm({ minutes: '20', focus: '', notes: '', rating: '', songId: '' })
      reload()
      toast('Sessão registada.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (session: PracticeSession) => {
    try {
      await del(`/practice/sessions/${session.id}`)
      reload()
      toast('Sessão eliminada.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack">
      <div className="row between">
        <p className="muted" style={{ fontSize: '0.9rem', margin: 0 }}>Histórico de sessões de treino com duração real.</p>
        <button className="btn primary" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> Registar sessão</button>
      </div>

      {loading && <Loading rows={3} />}
      {!loading && sessions.length === 0 && (
        <EmptyState icon="timer" title="Sem sessões" description="Usa o temporizador nas Ferramentas ou registra aqui uma sessão já realizada."
          action={<button className="btn primary" onClick={() => setOpen(true)}>Registar primeira sessão</button>} />
      )}

      <Card>
        <div className="list">
          {sessions.map((session) => (
            <div key={session.id} className="list-item">
              <div className="cover"><Icon name="timer" size={17} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="title">{formatDuration(session.duration_seconds)} · {session.focus || 'Sessão de prática'}</div>
                <div className="sub">
                  {formatDateTime(session.started_at)}
                  {session.songs?.length ? ` · ${session.songs.map((s) => s.title).join(', ')}` : ''}
                  {session.rating ? ` · ${session.rating}/5` : ''}
                </div>
                {session.notes && <div className="tiny muted" style={{ marginTop: 2 }}>{session.notes}</div>}
              </div>
              <button className="btn ghost icon" onClick={() => void remove(session)} title="Eliminar sessão">
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Modal
        open={open} onClose={() => setOpen(false)} title="Registar sessão"
        footer={(
          <>
            <button className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn primary" onClick={() => void create()} disabled={busy}>{busy ? 'A guardar…' : 'Guardar sessão'}</button>
          </>
        )}
      >
        <div className="form-grid">
          <Field label="Duração (minutos) *"><input className="input" type="number" min={1} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} /></Field>
          <Field label="Avaliação (1–5)"><input className="input" type="number" min={1} max={5} value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} /></Field>
        </div>
        <Field label="Foco"><input className="input" value={form.focus} onChange={(e) => setForm({ ...form, focus: e.target.value })} placeholder="Ex.: mudanças de acorde, ritmo" /></Field>
        <Field label="Música">
          <select className="select" value={form.songId} onChange={(e) => setForm({ ...form, songId: e.target.value })}>
            <option value="">Nenhuma</option>
            {songs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </Field>
        <Field label="Observações"><textarea className="textarea" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <p className="tiny muted">O tempo é somado à música seleccionada e aos objetivos com métrica de minutos.</p>
      </Modal>
    </div>
  )
}

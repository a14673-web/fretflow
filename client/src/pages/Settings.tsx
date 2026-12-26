import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { Link } from 'react-router-dom'
import { ArtistPicker } from '../components/CatalogPicker'
import { del, download, post, put, get } from '../lib/api'
import { Card, CardTitle, Confirm, Field, InfoNote, Loading, Modal, Pills } from '../components/ui'
import { Icon } from '../components/Icons'
import { TUNINGS } from '@shared/music.mjs'
import { LEVEL_LABEL, formatDateTime } from '../lib/format'
import type { Instrument, Profile, Settings } from '../lib/types'

const TABS = [
  { id: 'profile', label: 'Perfil' },
  { id: 'guitar', label: 'Guitarra' },
  { id: 'preferences', label: 'Preferências' },
  { id: 'privacy', label: 'Privacidade' },
  { id: 'backup', label: 'Cópias de segurança' },
  { id: 'security', label: 'Segurança' },
] as const

type FollowedArtist = { id: string; name: string; recognized: boolean; href: string | null }

export function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<string>(params.get('tab') ?? 'profile')

  const setTabWithParam = (id: string) => {
    setTab(id)
    setParams({ tab: id }, { replace: true })
  }

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Definições</h1>
          <p>Perfil, instrumento, preferências, privacidade, cópias de segurança e segurança da conta.</p>
        </div>
      </div>

      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTabWithParam(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="stack" style={{ gap: 18 }}>
          <Card id="artists"><FollowedArtistsCard /></Card>
          <ProfileTab />
        </div>
      )}
      {tab === 'guitar' && <GuitarTab />}
      {tab === 'preferences' && <PreferencesTab />}
      {tab === 'privacy' && <PrivacyTab />}
      {tab === 'backup' && <BackupTab />}
      {tab === 'security' && <SecurityTab />}
    </div>
  )
}


function FollowedArtistsCard() {
  const { toast } = useApp()
  const { data, loading, reload } = useApi<{ artists: FollowedArtist[] }>('/me/artists')
  const followed = data?.artists ?? []
  const removeArtist = async (id: string) => {
    try {
      await del(`/me/artists/${id}`)
      toast('Artista removido.', 'success')
      reload()
    } catch (err) { toast(errorMessage(err), 'error') }
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      <CardTitle title="Artistas que segues" action={<span className="pill">{followed.length}</span>} />
      <p className="muted-2" style={{ fontSize: '0.88rem', margin: 0 }}>
        Pesquisa real no catálogo: escreve, escolhe um resultado. Só os artistas reconhecidos alimentam as
        recomendações; os manuais ficam guardados e identificados como tal.
      </p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {followed.map((a) => (
          <span key={a.id} className="chip-removable" title={a.recognized ? 'Reconhecido no catálogo' : 'Registo manual'}>
            {a.recognized ? '●' : '○'}{' '}
            {a.href ? <Link to={a.href} style={{ color: 'inherit' }}>{a.name}</Link> : a.name}
            <button onClick={() => void removeArtist(a.id)} aria-label={`Remover ${a.name}`}>×</button>
          </span>
        ))}
        {!loading && !followed.length && <span className="tiny muted">Ainda não segues nenhum artista.</span>}
      </div>
      <ArtistPicker onAdded={reload} />
      <InfoNote>● reconhecido no catálogo · ○ registo manual (sem dados verificados, não gera sugestões de obras).</InfoNote>
    </div>
  )
}

function ProfileTab() {
  const { profile, setProfile, toast, refresh } = useApp()
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    displayName: profile?.display_name ?? '',
    level: profile?.level ?? 'beginner',
    experienceMonths: profile?.experience_months ?? 0,
    genres: (profile?.favorite_genres ?? []).join(', '),
    artists: (profile?.favorite_artists ?? []).join(', '),
    goal: profile?.main_goal ?? '',
    knownChords: (profile?.known_chords ?? []).join(', '),
    techniques: (profile?.known_techniques ?? []).join(', '),
    struggles: (profile?.struggles ?? []).join(', '),
    minutes: profile?.daily_goal_minutes ?? 20,
  })

  const save = async () => {
    setBusy(true)
    try {
      const res = await put<{ profile: Profile }>('/profile', {
        displayName: form.displayName,
        level: form.level,
        experienceMonths: Number(form.experienceMonths) || 0,
        favoriteGenres: form.genres.split(',').map((g) => g.trim()).filter(Boolean),
        favoriteArtists: form.artists.split(',').map((a) => a.trim()).filter(Boolean),
        mainGoal: form.goal,
        knownChords: form.knownChords.split(',').map((c) => c.trim()).filter(Boolean),
        knownTechniques: form.techniques.split(',').map((t) => t.trim()).filter(Boolean),
        struggles: form.struggles.split(',').map((s) => s.trim()).filter(Boolean),
        dailyGoalMinutes: Number(form.minutes) || 20,
        onboarded: true,
      })
      setProfile(res.profile)
      await refresh()
      toast('Perfil confirmado pela base de dados.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardTitle title="Perfil musical" action={busy ? <span className="chip">a guardar…</span> : null} />
      <div className="divider" style={{ margin: '4px 0 16px' }} />
      <div className="form-grid">
        <Field label="Nome"><input className="input" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
        <Field label="Meses de experiência">
          <input className="input" type="number" min={0} value={form.experienceMonths}
            onChange={(e) => setForm({ ...form, experienceMonths: Number(e.target.value) })} />
        </Field>
        <Field label="Objetivo diário (min)">
          <input className="input" type="number" min={5} max={240} value={form.minutes}
            onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })} />
        </Field>
      </div>
      <Field label="Nível">
        <Pills allowEmpty={false} value={form.level} onChange={(v) => v && setForm({ ...form, level: v })}
          options={Object.entries(LEVEL_LABEL).map(([k, label]) => ({ value: k as typeof form.level, label }))} />
      </Field>
      <Field label="Géneros favoritos" hint="Separa por vírgulas.">
        <input className="input" value={form.genres} onChange={(e) => setForm({ ...form, genres: e.target.value })} />
      </Field>
      <Field label="Artistas favoritos" hint="Escolhidos a partir de resultados, no cartão «Artistas que segues».">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {(profile?.favorite_artists ?? []).length === 0
            ? <span className="tiny muted">Nenhum artista escolhido.</span>
            : (profile?.favorite_artists ?? []).map((a) => <span key={a} className="pill">{a}</span>)}
          <Link className="btn tiny" to="/search">Escolher artistas</Link>
        </div>
      </Field>
      <Field label="Objetivo principal">
        <input className="input" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} />
      </Field>
      <div className="form-grid">
        <Field label="Acordes que já conheces" hint="Usado nas recomendações.">
          <input className="input" value={form.knownChords} onChange={(e) => setForm({ ...form, knownChords: e.target.value })} placeholder="C, G, Am, F" />
        </Field>
        <Field label="Técnicas conhecidas">
          <input className="input" value={form.techniques} onChange={(e) => setForm({ ...form, techniques: e.target.value })} placeholder="pestana, dedilhado" />
        </Field>
      </div>
      <Field label="Dificuldades actuais">
        <input className="input" value={form.struggles} onChange={(e) => setForm({ ...form, struggles: e.target.value })} placeholder="mudanças rápidas, ritmo" />
      </Field>
      <button className="btn primary" onClick={() => void save()} disabled={busy}>
        <Icon name="save" size={15} /> {busy ? 'A guardar…' : 'Guardar perfil'}
      </button>
    </Card>
  )
}

function GuitarTab() {
  const { instruments, defaultInstrument, setInstruments, toast, refresh } = useApp()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Instrument | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    name: 'Guitarra acústica', kind: 'acoustic', stringCount: 6, tuningId: 'standard',
    tuningCustom: 'E2,A2,D3,G3,B3,E4', fretCount: 12, isDefault: false, notes: '',
  })

  const openNew = () => {
    setEditing(null)
    setForm({ name: 'Guitarra acústica', kind: 'acoustic', stringCount: 6, tuningId: 'standard', tuningCustom: 'E2,A2,D3,G3,B3,E4', fretCount: 12, isDefault: instruments.length === 0, notes: '' })
    setOpen(true)
  }

  const openEdit = (instrument: Instrument) => {
    setEditing(instrument)
    const match = Object.entries(TUNINGS).find(([, t]) => t.notes.join(',') === instrument.tuning.join(','))
    setForm({
      name: instrument.name, kind: instrument.kind, stringCount: instrument.string_count,
      tuningId: match?.[0] ?? 'custom', tuningCustom: instrument.tuning.join(','),
      fretCount: instrument.fret_count, isDefault: instrument.is_default, notes: instrument.notes ?? '',
    })
    setOpen(true)
  }

  const save = async () => {
    setBusy(true)
    try {
      const tuning = form.tuningId === 'custom'
        ? form.tuningCustom.split(',').map((t) => t.trim().toUpperCase()).filter(Boolean)
        : TUNINGS[form.tuningId].notes
      const body = {
        name: form.name, kind: form.kind, stringCount: Number(form.stringCount), tuning,
        fretCount: Number(form.fretCount), isDefault: form.isDefault, notes: form.notes,
      }
      if (editing) await put(`/profile/instruments/${editing.id}`, body)
      else await post('/profile/instruments', body)
      const res = await get<{ instruments: Instrument[] }>('/profile/instruments')
      setInstruments(res.instruments)
      await refresh()
      setOpen(false)
      toast('Instrumento guardado.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (instrument: Instrument) => {
    try {
      await del(`/profile/instruments/${instrument.id}`)
      const res = await get<{ instruments: Instrument[] }>('/profile/instruments')
      setInstruments(res.instruments)
      await refresh()
      toast('Instrumento removido.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack">
      <div className="row between">
        <p className="muted" style={{ fontSize: '0.9rem', margin: 0 }}>
          O instrumento predefinido define a afinação, o número de cordas e as casas mostradas nas ferramentas.
        </p>
        <button className="btn primary" onClick={openNew}><Icon name="plus" size={15} /> Novo instrumento</button>
      </div>

      <div className="grid two">
        {instruments.map((instrument) => (
          <Card key={instrument.id}>
            <div className="row between" style={{ marginBottom: 6 }}>
              <h3 style={{ fontSize: '1rem' }}>{instrument.name}</h3>
              {instrument.is_default && <span className="chip accent">predefinido</span>}
            </div>
            <div className="stack tiny muted" style={{ gap: 3 }}>
              <span>{instrument.kind === 'twelve_string' ? '12 cordas' : `${instrument.string_count} cordas`} · {instrument.fret_count} casas</span>
              <span>Afinação: {instrument.tuning.join(' · ')}</span>
              {instrument.notes && <span>{instrument.notes}</span>}
            </div>
            <div className="row" style={{ gap: 6, marginTop: 10 }}>
              <button className="btn sm" onClick={() => openEdit(instrument)}><Icon name="edit" size={13} /> Editar</button>
              {!instrument.is_default && (
                <button className="btn sm ghost" onClick={() => void put(`/profile/instruments/${instrument.id}`, {
                  name: instrument.name, kind: instrument.kind, stringCount: instrument.string_count,
                  tuning: instrument.tuning, fretCount: instrument.fret_count, isDefault: true, notes: instrument.notes,
                }).then(async () => {
                  const res = await get<{ instruments: Instrument[] }>('/profile/instruments')
                  setInstruments(res.instruments); await refresh(); toast('Instrumento predefinido actualizado.', 'success')
                }).catch((err) => toast(errorMessage(err), 'error'))}>
                  Tornar predefinido
                </button>
              )}
              {instruments.length > 1 && (
                <button className="btn sm ghost" onClick={() => void remove(instrument)}><Icon name="trash" size={13} /></button>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={open} onClose={() => setOpen(false)} title={editing ? 'Editar instrumento' : 'Novo instrumento'}
        footer={(
          <>
            <button className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn primary" onClick={() => void save()} disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</button>
          </>
        )}
      >
        <div className="form-grid">
          <Field label="Nome *"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Tipo">
            <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="acoustic">Acústica</option>
              <option value="electric">Eléctrica</option>
              <option value="classical">Clássica</option>
              <option value="twelve_string">12 cordas</option>
              <option value="bass">Baixo</option>
              <option value="other">Outro</option>
            </select>
          </Field>
          <Field label="Número de cordas">
            <input className="input" type="number" min={4} max={12} value={form.stringCount}
              onChange={(e) => setForm({ ...form, stringCount: Number(e.target.value) })} />
          </Field>
          <Field label="Número de casas">
            <input className="input" type="number" min={5} max={24} value={form.fretCount}
              onChange={(e) => setForm({ ...form, fretCount: Number(e.target.value) })} />
          </Field>
        </div>
        <Field label="Afinação">
          <select className="select" value={form.tuningId}
            onChange={(e) => {
              const id = e.target.value
              setForm({ ...form, tuningId: id, tuningCustom: id === 'custom' ? form.tuningCustom : TUNINGS[id]?.notes.join(',') ?? form.tuningCustom })
            }}>
            {Object.entries(TUNINGS).map(([id, t]) => <option key={id} value={id}>{t.name}</option>)
            }
            <option value="custom">Personalizada</option>
          </select>
        </Field>
        <Field label="Notas da afinação (graves → agudas)" hint="Formato: E2,A2,D3,G3,B3,E4">
          <input className="input mono" value={form.tuningCustom} onChange={(e) => setForm({ ...form, tuningCustom: e.target.value, tuningId: 'custom' })} />
        </Field>
        <label className="checkbox" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
          Usar como instrumento predefinido
        </label>
        <Field label="Notas"><textarea className="textarea" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <InfoNote>Uma guitarra de 12 cordas tem 12 cordas agrupadas em 6 pares — não é o mesmo que 6 cordas.</InfoNote>
      </Modal>

      {defaultInstrument && (
        <InfoNote>
          Instrumento activo: <strong>{defaultInstrument.name}</strong> — {defaultInstrument.string_count} cordas,
          {' '}{defaultInstrument.fret_count} casas, afinação {defaultInstrument.tuning.join(' ')}.
        </InfoNote>
      )}
    </div>
  )
}

function PreferencesTab() {
  const { settings, setSettings, toast } = useApp()
  const [form, setForm] = useState<Settings>(settings ?? {
    user_id: '', theme: 'midnight', accent: 'amber', fret_count: 12, left_handed: false,
    notation: { showTab: true, showStaff: true, zoom: 1 },
    metronome: { bpm: 90, beats: 4, subdivision: 1, accent: true },
    microphone: { consent: false }, privacy: { analytics: false, externalLinks: true },
  })
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const res = await put<{ settings: Settings }>('/profile/settings', {
        theme: form.theme, accent: form.accent, fretCount: form.fret_count, leftHanded: form.left_handed,
        notation: form.notation, metronome: form.metronome, microphone: form.microphone, privacy: form.privacy,
      })
      setSettings(res.settings)
      toast('Preferências guardadas.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardTitle title="Aparência e comportamento" />
      <Field label="Tema">
        <Pills allowEmpty={false} value={form.theme} onChange={(v) => v && setForm({ ...form, theme: v })}
          options={[{ value: 'midnight', label: 'Meia-noite' }, { value: 'graphite', label: 'Grafite' }]} />
      </Field>
      <Field label="Cor de destaque">
        <Pills allowEmpty={false} value={form.accent} onChange={(v) => v && setForm({ ...form, accent: v })}
          options={[{ value: 'amber', label: 'Âmbar' }, { value: 'teal', label: 'Verde-água' }, { value: 'violet', label: 'Violeta' }]} />
      </Field>
      <div className="form-grid">
        <Field label="Casas visíveis no braço">
          <input className="input" type="number" min={5} max={24} value={form.fret_count}
            onChange={(e) => setForm({ ...form, fret_count: Number(e.target.value) })} />
        </Field>
        <Field label="Andamento inicial do metrónomo">
          <input className="input" type="number" min={40} max={240} value={form.metronome.bpm ?? 90}
            onChange={(e) => setForm({ ...form, metronome: { ...form.metronome, bpm: Number(e.target.value) } })} />
        </Field>
      </div>
      <label className="checkbox" style={{ marginBottom: 12 }}>
        <input type="checkbox" checked={form.left_handed}
          onChange={(e) => setForm({ ...form, left_handed: e.target.checked })} />
        Sou canhoto (inverter o braço nas visualizações)
      </label>
      <button className="btn primary" onClick={() => void save()} disabled={busy}>
        <Icon name="save" size={15} /> {busy ? 'A guardar…' : 'Guardar preferências'}
      </button>
    </Card>
  )
}

function PrivacyTab() {
  const { settings, toast } = useApp()
  const health = useApi<{ status: string; database: string; version: string; songs: number; sessions: number }>('/health')

  return (
    <div className="stack">
      <Card>
        <CardTitle title="Privacidade" />
        <ul style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.7 }} className="muted-2">
          <li>A aplicação é de utilizador único: não há registo público nem perfis adicionais.</li>
          <li>Todas as rotas de dados exigem sessão válida e as tabelas têm Row Level Security forçado.</li>
          <li>O áudio do microfone é analisado apenas no navegador; nunca é gravado nem transmitido.</li>
          <li>Nenhum dado é enviado a terceiros: sem analytics, sem publicidade, sem fontes externas.</li>
          <li>As páginas estão marcadas como não indexáveis (noindex).</li>
        </ul>
        <div className="divider" />
        <label className="checkbox">
          <input type="checkbox" checked={Boolean(settings?.microphone?.consent)} readOnly />
          Consentimento de microfone registado nas preferências (podes alterá-lo ao usar o afinador)
        </label>
      </Card>

      <Card>
        <CardTitle title="Servidor e base de dados" action={<span className="chip ok">{health.data?.status ?? '—'}</span>} />
        {health.loading && <Loading rows={1} />}
        {health.data && (
          <div className="stack tiny muted" style={{ gap: 4 }}>
            <span>Base de dados: {health.data.database}</span>
            <span>Motor: {health.data.version}</span>
            <span>Músicas guardadas: {health.data.songs} · Sessões: {health.data.sessions}</span>
          </div>
        )}
      </Card>
    </div>
  )
}

function BackupTab() {
  const { toast } = useApp()
  const [includeFiles, setIncludeFiles] = useState(true)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<{ preview: Record<string, unknown>; mode: string } | null>(null)
  const [pendingBackup, setPendingBackup] = useState<unknown>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const history = useApi<{ backups: { kind: string; mode: string | null; items: Record<string, number>; byte_size: number; created_at: string }[] }>('/backup/history')

  const exportNow = async () => {
    setBusy(true)
    try {
      await download(`/backup/export?includeFiles=${includeFiles}`, `fretflow-backup-${new Date().toISOString().slice(0, 10)}.json`)
      history.reload()
      toast('Cópia exportada. Guarda o ficheiro num local seguro.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const pickFile = async (file: File) => {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      setPendingBackup(parsed)
      const res = await post<{ preview: Record<string, unknown> }>('/backup/import', { backup: parsed, mode: 'merge', dryRun: true })
      setPreview({ preview: res.preview, mode: 'merge' })
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const runImport = async () => {
    if (!pendingBackup) return
    setBusy(true)
    try {
      const res = await post<{ imported: Record<string, number> }>('/backup/import', {
        backup: pendingBackup, mode, dryRun: false, confirm: mode === 'replace' ? confirmReplace : undefined,
      })
      toast(`Importação concluída: ${res.imported.songs} músicas novas, ${res.imported.skippedSongs ?? 0} ignoradas por duplicação.`, 'success')
      setPreview(null)
      setPendingBackup(null)
      setConfirmReplace(false)
      history.reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <Card>
        <CardTitle title="Exportar" />
        <p className="muted-2" style={{ fontSize: '0.9rem' }}>
          Exporta tudo: perfil, instrumentos, músicas, secções, histórico de estados, sessões, objetivos, competências,
          ficheiros pessoais, estados de acordes e atividade. Nunca inclui palavras-passe nem tokens.
        </p>
        <label className="checkbox" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={includeFiles} onChange={(e) => setIncludeFiles(e.target.checked)} />
          Incluir ficheiros (PDF, MIDI, tablaturas) — ficheiro maior
        </label>
        <button className="btn primary" onClick={() => void exportNow()} disabled={busy}>
          <Icon name="download" size={15} /> {busy ? 'A preparar…' : 'Exportar JSON completo'}
        </button>
      </Card>

      <Card>
        <CardTitle title="Importar / restaurar" />
        <input
          ref={fileRef} type="file" accept="application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickFile(f); e.target.value = '' }}
        />
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} /> Escolher ficheiro</button>
          <div className="seg">
            <button className={mode === 'merge' ? 'active' : ''} onClick={() => setMode('merge')}>Juntar (sem duplicar)</button>
            <button className={mode === 'replace' ? 'active' : ''} onClick={() => setMode('replace')}>Substituir tudo</button>
          </div>
        </div>
        <InfoNote>
          «Juntar» mantém os dados actuais e adiciona apenas músicas que não existam (por título + artista).
          «Substituir» apaga os dados actuais — exige confirmação explícita.
        </InfoNote>
      </Card>

      {preview && (
        <Modal
          open onClose={() => { setPreview(null); setPendingBackup(null) }}
          title="Pré-visualização da importação"
          footer={(
            <>
              <button className="btn" onClick={() => { setPreview(null); setPendingBackup(null) }} disabled={busy}>Cancelar</button>
              {mode === 'replace' && (
                <label className="checkbox" style={{ marginRight: 'auto' }}>
                  <input type="checkbox" checked={confirmReplace} onChange={(e) => setConfirmReplace(e.target.checked)} />
                  Confirmo que quero apagar os dados actuais
                </label>
              )}
              <button className="btn primary" onClick={() => void runImport()}
                disabled={busy || (mode === 'replace' && !confirmReplace)}>
                {busy ? 'A importar…' : mode === 'replace' ? 'Substituir dados' : 'Juntar dados'}
              </button>
            </>
          )}
        >
          <div className="stack">
            {Object.entries(preview.preview).map(([key, value]) => (
              <div key={key} className="row between">
                <span className="tiny muted">{key}</span>
                <span className="tiny">
                  {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                </span>
              </div>
            ))}
          </div>
        </Modal>
      )}

      <Card>
        <CardTitle title="Histórico de cópias" />
        {history.loading && <Loading rows={1} />}
        {(history.data?.backups.length ?? 0) === 0 ? (
          <p className="muted" style={{ fontSize: '0.9rem' }}>Sem cópias registadas. Recomenda-se uma exportação semanal.</p>
        ) : (
          <div className="list">
            {history.data?.backups.map((b, i) => (
              <div key={i} className="list-item">
                <div className="cover"><Icon name={b.kind === 'export' ? 'download' : 'upload'} size={15} /></div>
                <div style={{ flex: 1 }}>
                  <div className="title" style={{ fontSize: '0.9rem' }}>{b.kind === 'export' ? 'Exportação' : 'Importação'} {b.mode ? `(${b.mode})` : ''}</div>
                  <div className="sub">{formatDateTime(b.created_at)} · {(b.byte_size / 1024).toFixed(0)} KB</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function SecurityTab() {
  const { toast, user } = useApp()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [busy, setBusy] = useState(false)

  const change = async () => {
    if (next !== confirmPw) { toast('As palavras-passe novas não coincidem.', 'error'); return }
    setBusy(true)
    try {
      await post('/auth/password', { currentPassword: current, newPassword: next })
      setCurrent(''); setNext(''); setConfirmPw('')
      toast('Palavra-passe alterada. As outras sessões foram encerradas.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <Card>
        <CardTitle title="Conta" />
        <div className="row between" style={{ marginBottom: 12 }}>
          <span className="tiny muted">Email</span><strong>{user?.email}</strong>
        </div>
        <InfoNote>Existe apenas uma conta nesta instalação. Não há recuperação automática de palavra-passe por email.</InfoNote>
      </Card>

      <Card>
        <CardTitle title="Alterar palavra-passe" />
        <Field label="Palavra-passe actual">
          <input className="input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="Nova palavra-passe" hint="Mínimo 10 caracteres, com letras e números.">
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Confirmar nova palavra-passe">
          <input className="input" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" />
        </Field>
        <button className="btn primary" onClick={() => void change()} disabled={busy || !current || !next}>
          {busy ? 'A guardar…' : 'Alterar palavra-passe'}
        </button>
      </Card>
    </div>
  )
}

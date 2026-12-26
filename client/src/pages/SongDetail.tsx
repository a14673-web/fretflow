import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { del, get, patch, post, put } from '../lib/api'
import { Card, CardTitle, Confirm, EmptyState, Field, InfoNote, Loading, Modal } from '../components/ui'
import { Icon } from '../components/Icons'
import { TabView } from '../components/TabView'
import { TabEditor } from '../components/TabEditor'
import { parseMusicXml, parseMidi, type Score } from '../lib/notation'
import {
  SONG_STATUS_LABEL, SECTION_KIND_LABEL, SECTION_STATUS_LABEL, formatDate, formatDuration,
  formatDateTime, initials, relativeTime,
} from '../lib/format'
import { ChordChip } from '../components/ChordChip'
import type {
  ContentFile, Profile, SectionKind, SectionStatus, Song, SongSection, StatusHistoryEntry,
} from '../lib/types'

type SongResponse = {
  song: Song
  sections: SongSection[]
  history: StatusHistoryEntry[]
  files: ContentFile[]
}

const TABS = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'sections', label: 'Secções' },
  { id: 'score', label: 'Partitura & tablatura' },
  { id: 'practice', label: 'Prática' },
  { id: 'history', label: 'Histórico' },
] as const

export function SongDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { toast, defaultInstrument } = useApp()
  const data = useApi<SongResponse>(id ? `/songs/${id}` : null)
  const progress = useApi<{ overview?: unknown }>(null)
  const [tab, setTab] = useState<string>(params.get('tab') ?? 'overview')
  const [busy, setBusy] = useState(false)

  useEffect(() => { void progress }, [])

  const song = data.data?.song
  const sections = data.data?.sections ?? []
  const files = data.data?.files ?? []

  const changeStatus = async (status: Song['status']) => {
    if (!song) return
    setBusy(true)
    try {
      await patch(`/songs/${song.id}/status`, { status, previousStatus: song.status })
      data.reload()
      toast(`Estado guardado: ${SONG_STATUS_LABEL[status]}`, 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const addSection = async (name: string, kind: SectionKind) => {
    if (!song) return
    try {
      await post(`/songs/${song.id}/sections`, { name, kind, status: 'todo' })
      data.reload()
      toast('Secção criada.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const updateSection = async (section: SongSection, patchBody: Record<string, unknown>) => {
    if (!song) return
    try {
      await patch(`/songs/${song.id}/sections/${section.id}`, patchBody)
      data.reload()
      toast('Secção guardada.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const removeSection = async (section: SongSection) => {
    if (!song) return
    try {
      await del(`/songs/${song.id}/sections/${section.id}`)
      data.reload()
      toast('Secção removida.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  if (data.loading) return <Loading rows={4} />
  if (data.error) return <EmptyState title="Não foi possível abrir a música" description={data.error} action={<Link className="btn" to="/music">Voltar à biblioteca</Link>} />
  if (!song) return null

  const masteredSections = sections.filter((s) => s.status === 'mastered').length

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="row" style={{ gap: 8 }}>
        <Link className="btn ghost sm" to="/music"><Icon name="arrowLeft" size={15} /> Biblioteca</Link>
      </div>

      <div className="row" style={{ alignItems: 'flex-start', gap: 18 }}>
        <div className="cover lg" style={{ width: 96, height: 96, flexBasis: 96, fontSize: '1.4rem' }}>
          {song.cover_url ? <img src={song.cover_url} alt="" /> : initials(song.title)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: '1.6rem' }}>{song.title}</h1>
          <p className="muted-2" style={{ margin: '2px 0 10px' }}>
            {song.artist || 'Sem artista'}{song.album ? ` · ${song.album}` : ''}{song.genre ? ` · ${song.genre}` : ''}
          </p>
          <div className="row" style={{ gap: 6 }}>
            <span className={`chip ${song.status === 'known' ? 'ok' : song.status === 'learning' ? 'accent' : ''}`}>
              {SONG_STATUS_LABEL[song.status]}
            </span>
            {song.song_key && <span className="chip">Tonalidade: {song.song_key}</span>}
            {song.capo > 0 && (
              <span className="chip" title={song.capo_verified ? 'Confirmado para esta música' : 'Valor registado manualmente — não confirmado na fonte'}>
                Capotraste {song.capo}ª{song.capo_verified ? '' : ' (por confirmar)'}
              </span>
            )}
            {song.bpm && <span className="chip">{song.bpm} BPM</span>}
            {song.difficulty && <span className="chip">Dificuldade {song.difficulty}/5 {song.difficulty_source === 'estimate' ? '(estimativa)' : ''}</span>}
            {song.is_favorite && <span className="chip accent"><Icon name="starFill" size={12} /> Favorita</span>}
          </div>
        </div>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <select className="select" style={{ width: 'auto' }} value={song.status} disabled={busy}
          onChange={(e) => void changeStatus(e.target.value as Song['status'])}>
          {(Object.keys(SONG_STATUS_LABEL) as Song['status'][]).map((s) => (
            <option key={s} value={s}>{SONG_STATUS_LABEL[s]}</option>
          ))}
        </select>
        <button className="btn" onClick={() => setTab('practice')}><Icon name="timer" size={15} /> Praticar</button>
        <button className="btn ghost" onClick={() => { setParams({ tab: 'score' }); setTab('score') }}>
          <Icon name="music" size={15} /> Ver tablatura
        </button>
        {song.source_url && (
          <a className="btn ghost" href={song.source_url} target="_blank" rel="noreferrer noopener">
            <Icon name="link" size={15} /> Fonte oficial
          </a>
        )}
      </div>

      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => { setTab(t.id); setParams({ tab: t.id }, { replace: true }) }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid two">
          <Card>
            <CardTitle title="Detalhes musicais" />
            <div className="stack" style={{ gap: 10 }}>
              <DetailRow label="Afinação" value={(song.tuning ?? defaultInstrument?.tuning ?? []).join(' · ') || '—'} />
              <DetailRow label="Acordes" value={(song.chords ?? []).join(', ') || 'Não registados'} />
              {song.rhythm_pattern && (
                <DetailRow label="Padrão rítmico" value={
                  <Link to={`/rhythms?p=${song.rhythm_pattern}`} className="chip click">Ver padrão com setas</Link>
                } />
              )}
              <DetailRow label="Progressão" value={song.progression || 'Não registada'} />
              <DetailRow label="Ritmo" value={song.rhythm || 'Não registado'} />
              <DetailRow label="Técnicas" value={(song.techniques ?? []).join(', ') || 'Não registadas'} />
              <DetailRow label="Adicionada" value={formatDate(song.created_at)} />
              <DetailRow label="Última prática" value={relativeTime(song.last_practiced_at)} />
              <DetailRow label="Tempo praticado" value={formatDuration(song.practice_seconds)} />
            </div>
          </Card>
          <Card>
            <CardTitle title="Notas pessoais" />
            {song.notes ? (
              <p style={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem' }}>{song.notes}</p>
            ) : (
              <p className="muted" style={{ fontSize: '0.9rem' }}>
                Ainda sem notas. Podes escrever observações na edição da música (podem ser longas).
              </p>
            )}
            <div className="divider" />
            <div className="row between">
              <div className="stat">
                <span className="value">{masteredSections}/{sections.length}</span>
                <span className="label">Secções dominadas</span>
              </div>
              <button className="btn sm" onClick={() => setTab('sections')}>Organizar secções</button>
            </div>
            <div className="divider" />
            {(song.chords ?? []).length > 0 && (
              <>
                <div className="tiny muted" style={{ marginBottom: 8 }}>Diagramas dos acordes desta música</div>
                <div className="chord-inline-row">
                  {(song.chords ?? []).map((c) => <ChordChip key={c} name={c} size={92} />)}
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      {tab === 'sections' && (
        <SectionsTab
          song={song}
          sections={sections}
          onAdd={addSection}
          onUpdate={updateSection}
          onRemove={removeSection}
        />
      )}

      {tab === 'score' && (
        <ScoreTab song={song} files={files} onChanged={data.reload} tuning={song.tuning ?? defaultInstrument?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']} />
      )}

      {tab === 'practice' && (
        <PracticeTab song={song} onLogged={data.reload} />
      )}

      {tab === 'history' && (
        <Card>
          <CardTitle title="Histórico de estados" />
          {(data.data?.history.length ?? 0) === 0 && <p className="muted">Sem alterações registadas.</p>}
          <div className="list">
            {data.data?.history.map((h) => (
              <div key={h.id} className="list-item">
                <div className="badge-dot" style={{ background: 'var(--accent)' }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.9rem' }}>
                    {h.from_status ? `${SONG_STATUS_LABEL[h.from_status]} → ` : ''}
                    <strong>{SONG_STATUS_LABEL[h.to_status]}</strong>
                  </div>
                  <div className="sub">{h.note || 'Alteração de estado'} · {formatDateTime(h.changed_at)}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="row between" style={{ alignItems: 'baseline', gap: 12 }}>
      <span className="tiny muted">{label}</span>
      <span style={{ fontSize: '0.9rem', textAlign: 'right' }}>{value}</span>
    </div>
  )
}

function SectionsTab({
  song, sections, onAdd, onUpdate, onRemove,
}: {
  song: Song
  sections: SongSection[]
  onAdd: (name: string, kind: SectionKind) => Promise<void>
  onUpdate: (section: SongSection, body: Record<string, unknown>) => Promise<void>
  onRemove: (section: SongSection) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<SectionKind>('verse')
  const [editing, setEditing] = useState<SongSection | null>(null)
  const [tabsText, setTabsText] = useState('')

  const submit = async () => {
    if (!name.trim()) return
    await onAdd(name.trim(), kind)
    setName('')
  }

  return (
    <div className="stack">
      <Card>
        <CardTitle title="Adicionar secção" />
        <div className="row" style={{ gap: 8 }}>
          <input className="input" style={{ flex: '1 1 220px' }} value={name} placeholder="Ex.: Refrão, Solo 1, Intro"
            onChange={(e) => setName(e.target.value)} />
          <select className="select" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as SectionKind)}>
            {Object.entries(SECTION_KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <button className="btn primary" onClick={() => void submit()} disabled={!name.trim()}>
            <Icon name="plus" size={15} /> Adicionar
          </button>
        </div>
        <div className="row" style={{ gap: 6, marginTop: 10 }}>
          {['intro', 'verse', 'chorus', 'bridge', 'riff', 'solo', 'outro'].map((k) => (
            <button key={k} className="chip click"
              onClick={() => { setKind(k as SectionKind); if (!name) setName(SECTION_KIND_LABEL[k]) }}>
              + {SECTION_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </Card>

      {sections.length === 0 ? (
        <EmptyState
          icon="list"
          title="Sem secções"
          description="Divide a música em partes (introdução, versos, refrão, ponte, riffs, solos) e acompanha o estado de cada uma."
        />
      ) : (
        <div className="grid two">
          {sections.map((section) => (
            <Card key={section.id}>
              <div className="row between" style={{ marginBottom: 8 }}>
                <div>
                  <h3 style={{ fontSize: '0.98rem' }}>{section.name}</h3>
                  <span className="tiny muted">{SECTION_KIND_LABEL[section.kind]}</span>
                </div>
                <button className="btn ghost icon" onClick={() => void onRemove(section)} title="Remover secção">
                  <Icon name="trash" size={15} />
                </button>
              </div>
              <div className="row" style={{ gap: 6, marginBottom: 10 }}>
                {(['todo', 'learning', 'practiced', 'mastered'] as SectionStatus[]).map((s) => (
                  <button
                    key={s}
                    className={`chip click ${section.status === s ? 'active' : ''}`}
                    onClick={() => void onUpdate(section, { status: s })}
                  >
                    {SECTION_STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
              {section.notes && <p className="tiny muted" style={{ whiteSpace: 'pre-wrap' }}>{section.notes}</p>}
              {section.tabs && <pre className="tab-grid tiny" style={{ overflowX: 'auto', color: 'var(--text-2)' }}>{section.tabs}</pre>}
              <button className="btn sm" onClick={() => { setEditing(section); setTabsText(section.tabs ?? '') }}>
                <Icon name="edit" size={13} /> Tablatura / notas
              </button>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Secção «${editing?.name ?? ''}»`}
        footer={(
          <>
            <button className="btn" onClick={() => setEditing(null)}>Cancelar</button>
            <button
              className="btn primary"
              onClick={async () => {
                if (!editing) return
                await onUpdate(editing, { tabs: tabsText })
                setEditing(null)
              }}
            >
              Guardar
            </button>
          </>
        )}
      >
        <Field label="Tablatura em texto" hint="Formato de tablatura de texto. Guardado na base de dados junto da secção.">
          <textarea className="textarea mono tab-input" style={{ minHeight: 180 }} value={tabsText}
            onChange={(e) => setTabsText(e.target.value)}
            placeholder={'e|----------------|\nB|----------------|\nG|----------------|\nD|----------------|\nA|----------------|\nE|----------------|'} />
        </Field>
        <InfoNote>Para tablatura reproduzível e partitura, usa o separador «Partitura & tablatura».</InfoNote>
        <div className="tiny muted" style={{ marginTop: 8 }}>Música: {song.title}</div>
      </Modal>
    </div>
  )
}

function ScoreTab({
  song, files, onChanged, tuning,
}: { song: Song; files: ContentFile[]; onChanged: () => void; tuning: string[] }) {
  const { toast } = useApp()
  const [activeScore, setActiveScore] = useState<Score | null>(null)
  const [mode, setMode] = useState<'library' | 'editor'>('library')
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState(1)
  const fileInput = useRef<HTMLInputElement>(null)
  const [pendingImport, setPendingImport] = useState<{ file: File; kind: 'musicxml' | 'midi' | 'pdf' } | null>(null)

  const loadScore = async (file: ContentFile) => {
    try {
      const res = await get<{ file: ContentFile }>(`/files/${file.id}`)
      const json = res.file.json_content as Score | undefined
      if (json && json.notes) { setActiveScore({ ...json, source: json.source ?? 'authored' }); return }
      if (file.kind === 'tab_json') toast('Este ficheiro não tem notas guardadas.', 'error')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const handleFile = async (file: File, kind: 'musicxml' | 'midi' | 'pdf') => {
    setBusy(true)
    try {
      if (kind === 'pdf') {
        const base64 = await fileToBase64(file)
        const res = await post<{ file: ContentFile }>('/files', {
          name: file.name, kind: 'pdf', mimeType: 'application/pdf', dataBase64: base64, songId: song.id, fidelity: 'imported',
        })
        onChanged()
        toast('PDF guardado. Podes consultá-lo aqui.', 'success')
        setPendingImport(null)
        void res
        return
      }
      const text = kind === 'midi' ? null : await file.text()
      const buffer = kind === 'midi' ? await file.arrayBuffer() : null
      const score = kind === 'musicxml' ? parseMusicXml(text!) : parseMidi(buffer!)
      score.title = score.title || song.title
      setActiveScore(score)
      const res = await post<{ file: ContentFile }>('/files', {
        name: file.name, kind: kind === 'midi' ? 'midi' : 'musicxml',
        jsonContent: score, songId: song.id, fidelity: 'imported',
        mimeType: kind === 'midi' ? 'audio/midi' : 'application/vnd.recordare.musicxml+xml',
      })
      onChanged()
      toast(`Importado: ${score.notes.length} notas verificadas. Guardado na base de dados.`, 'success')
      setPendingImport(null)
      void res
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const saveAuthored = async (score: Score) => {
    setBusy(true)
    try {
      await post('/files', {
        name: `${score.title || 'Exercício'} (tab)`, kind: 'tab_json', jsonContent: score,
        songId: song.id, fidelity: 'authored',
      })
      onChanged()
      setActiveScore(score)
      setMode('library')
      toast('Exercício guardado na biblioteca.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const tabFiles = files.filter((f) => f.kind !== 'image')

  return (
    <div className="stack">
      <Card>
        <div className="row between" style={{ marginBottom: 12 }}>
          <div className="seg">
            <button className={mode === 'library' ? 'active' : ''} onClick={() => setMode('library')}>Biblioteca</button>
            <button className={mode === 'editor' ? 'active' : ''} onClick={() => setMode('editor')}>Editor</button>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" onClick={() => fileInput.current?.click()} disabled={busy}>
              <Icon name="upload" size={14} /> Importar MusicXML / MIDI / PDF
            </button>
            <button className="btn ghost icon" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))} title="Reduzir">
              <Icon name="zoomOut" size={15} />
            </button>
            <button className="btn ghost icon" onClick={() => setZoom((z) => Math.min(2, z + 0.2))} title="Ampliar">
              <Icon name="zoomIn" size={15} />
            </button>
          </div>
        </div>

        <input
          ref={fileInput} type="file" hidden
          accept=".xml,.musicxml,.mxl,.mid,.midi,.pdf"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (!file) return
            const lower = file.name.toLowerCase()
            const kind = lower.endsWith('.pdf') ? 'pdf' : lower.endsWith('.mid') || lower.endsWith('.midi') ? 'midi' : 'musicxml'
            setPendingImport({ file, kind })
            e.target.value = ''
          }}
        />

        {mode === 'editor' ? (
          <TabEditor tuning={tuning} initial={activeScore} onSave={(s) => void saveAuthored(s)} saving={busy} />
        ) : (
          <div className="stack">
            {activeScore ? (
              <TabView score={activeScore} zoom={zoom} />
            ) : (
              <EmptyState
                icon="music"
                title="Sem partitura activa"
                description="Importa um MusicXML ou MIDI do teu próprio material, cria um exercício no editor, ou abre um dos conteúdos guardados abaixo."
              />
            )}

            {tabFiles.length > 0 && (
              <>
                <div className="divider" />
                <h3 style={{ fontSize: '0.95rem' }}>Conteúdos guardados</h3>
                <div className="list">
                  {tabFiles.map((file) => (
                    <div key={file.id} className="list-item">
                      <div className="cover"><Icon name={file.kind === 'pdf' ? 'folder' : 'music'} size={17} /></div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="title">{file.name}</div>
                        <div className="sub">
                          {file.kind.toUpperCase()} · {(file.byte_size / 1024).toFixed(0)} KB · {file.fidelity}
                          {' · '}{formatDate(file.created_at)}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        {(file.kind === 'tab_json' || file.kind === 'musicxml' || file.kind === 'midi') && (
                          <button className="btn sm" onClick={() => void loadScore(file)}>Abrir</button>
                        )}
                        {file.kind === 'pdf' && (
                          <a className="btn sm" href={`/api/files/${file.id}/raw`} target="_blank" rel="noreferrer">
                            <Icon name="folder" size={13} /> Ver PDF
                          </a>
                        )}
                        <button
                          className="btn ghost icon"
                          onClick={async () => {
                            try {
                              await del(`/files/${file.id}`)
                              onChanged()
                              toast('Ficheiro removido.', 'success')
                            } catch (err) { toast(errorMessage(err), 'error') }
                          }}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <InfoNote>
              Importação honesta: MusicXML e MIDI são convertidos para uma linha melódica no braço (com corda e casa),
              e o PDF é guardado como documento. Não há promessa de fidelidade total de engraving.
            </InfoNote>
          </div>
        )}
      </Card>

      <Confirm
        open={Boolean(pendingImport)}
        title="Importar ficheiro"
        confirmLabel="Importar e guardar"
        busy={busy}
        message={(
          <>
            <p>{pendingImport?.file.name} ({(pendingImport ? pendingImport.file.size / 1024 : 0).toFixed(0)} KB)</p>
            <p className="tiny muted">
              Confirma que tens direito a usar este conteúdo. O ficheiro fica associado a «{song.title}» na tua biblioteca privada.
            </p>
          </>
        )}
        onCancel={() => setPendingImport(null)}
        onConfirm={() => { if (pendingImport) void handleFile(pendingImport.file, pendingImport.kind) }}
      />
    </div>
  )
}

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  let binary = ''
  const bytes = new Uint8Array(buffer)
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function PracticeTab({ song, onLogged }: { song: Song; onLogged: () => void }) {
  const { toast } = useApp()
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [focus, setFocus] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const interval = useRef<number | null>(null)
  const profile = useApi<{ profile: Profile }>('/profile')

  useEffect(() => {
    if (running) {
      interval.current = window.setInterval(() => setSeconds((s) => s + 1), 1000)
      return () => { if (interval.current) window.clearInterval(interval.current) }
    }
    return undefined
  }, [running])

  useEffect(() => () => { if (interval.current) window.clearInterval(interval.current) }, [])

  const log = async () => {
    if (seconds < 5) { toast('A sessão é demasiado curta para registar (mínimo 5 s).', 'error'); return }
    setBusy(true)
    try {
      await post('/practice/sessions', {
        durationSeconds: seconds,
        focus: focus || `Prática de «${song.title}»`,
        songIds: [song.id],
        notes,
      })
      setSeconds(0)
      setRunning(false)
      setNotes('')
      onLogged()
      toast('Sessão registada na base de dados.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid two">
      <Card>
        <CardTitle title="Temporizador de prática" />
        <div className="center stack" style={{ gap: 12 }}>
          <div style={{ fontSize: '2.6rem', fontWeight: 700, letterSpacing: '-0.04em' }}>
            {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className={`btn ${running ? '' : 'primary'}`} onClick={() => setRunning((r) => !r)}>
              <Icon name={running ? 'pause' : 'play'} size={15} /> {running ? 'Pausar' : seconds ? 'Continuar' : 'Iniciar'}
            </button>
            <button className="btn" onClick={() => { setSeconds(0); setRunning(false) }}>Reiniciar</button>
            <button className="btn primary" onClick={() => void log()} disabled={busy || seconds < 5}>
              <Icon name="save" size={15} /> Registar sessão
            </button>
          </div>
          <div className="tiny muted">
            Objetivo diário: {profile.data?.profile?.daily_goal_minutes ?? 20} min
          </div>
        </div>
        <div className="divider" />
        <Field label="Foco da sessão">
          <input className="input" value={focus} onChange={(e) => setFocus(e.target.value)}
            placeholder="Ex.: consolidar a ponte" />
        </Field>
        <Field label="Observações">
          <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </Card>

      <Card>
        <CardTitle title="Como praticar esta música" />
        <ol style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.7 }}>
          <li>Começa pela secção com estado «por começar» de menor dificuldade.</li>
          <li>Metrónomo a um tempo em que consigas tocar sem erros 3 vezes seguidas.</li>
          <li>8 minutos nessa secção, 2 minutos de pausa, depois outra secção.</li>
          <li>Marca a secção como «praticada» quando a tocas 3 vezes limpa.</li>
          <li>Só marca «dominada» quando a tocas do início ao fim sem parar.</li>
        </ol>
        <div className="divider" />
        <div className="row between">
          <span className="tiny muted">Tempo total registado nesta música</span>
          <strong>{formatDuration(song.practice_seconds)}</strong>
        </div>
        <div className="divider" />
        <Link className="btn block" to="/tools?tab=metronome"><Icon name="metronome" size={15} /> Abrir metrónomo</Link>
      </Card>
    </div>
  )
}

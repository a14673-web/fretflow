import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { del, patch, post, put } from '../lib/api'
import { Card, Confirm, EmptyState, Field, Loading, Modal, InfoNote } from '../components/ui'
import { Icon } from '../components/Icons'
import {
  SongForm, emptySongForm, songToForm, formToPayload, readFormState, clearDraft,
  type SongFormValues,
} from '../components/SongForm'
import { WorkPicker } from '../components/CatalogPicker'
import { SONG_STATUS_LABEL, initials, relativeTime, formatDuration } from '../lib/format'
import type { Song, SongStatus } from '../lib/types'

const STATUS_FILTERS: { value: SongStatus | null; label: string }[] = [
  { value: null, label: 'Todas' },
  { value: 'known', label: 'Já sei tocar' },
  { value: 'learning', label: 'A aprender' },
  { value: 'want', label: 'Quero aprender' },
  { value: 'paused', label: 'Pausadas' },
]

const SORTS = [
  { value: 'updated', label: 'Actualizadas' },
  { value: 'title', label: 'Título' },
  { value: 'artist', label: 'Artista' },
  { value: 'difficulty', label: 'Dificuldade' },
  { value: 'practiced', label: 'Praticadas' },
]

export function MyMusicPage() {
  const { toast, defaultInstrument } = useApp()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const search = params.get('search') ?? ''
  const status = params.get('status')
  const favorite = params.get('favorite') === 'true'
  const sort = params.get('sort') ?? 'updated'
  const [createOpen, setCreateOpen] = useState(params.get('new') === '1')
  const [createMode, setCreateMode] = useState<'catalog' | 'manual'>('catalog')

  const query = useMemo(() => {
    const qs = new URLSearchParams()
    if (search) qs.set('search', search)
    if (status) qs.set('status', status)
    if (favorite) qs.set('favorite', 'true')
    qs.set('sort', sort)
    return `/songs?${qs.toString()}`
  }, [search, status, favorite, sort])

  const songs = useApi<{ songs: Song[] }>(query)
  const meta = useApi<{ byStatus: Record<SongStatus, number>; total: number; artists: { artist: string; n: number }[] }>('/songs/meta')
  const editing = useApi<{ song: Song; } | null>(null)

  const [editSong, setEditSong] = useState<Song | null>(null)
  const [deleteSong, setDeleteSong] = useState<Song | null>(null)
  const [busy, setBusy] = useState(false)
  const formRef = useRef<HTMLDivElement>(null)

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null || value === '') next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const create = async () => {
    const values = readFormState(formRef.current)
    if (!values) return
    if (!values.title.trim()) { toast('O título é obrigatório.', 'error'); return }
    setBusy(true)
    try {
      const res = await post<{ song: Song }>('/songs', formToPayload(values, defaultInstrument?.tuning ?? null))
      clearDraft()
      setCreateOpen(false)
      updateParam('new', null)
      songs.reload()
      meta.reload()
      toast(`«${res.song.title}» guardada na base de dados.`, 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const saveEdit = async () => {
    if (!editSong) return
    const values = readFormState(formRef.current)
    if (!values) return
    setBusy(true)
    try {
      await put(`/songs/${editSong.id}`, formToPayload(values, editSong.tuning))
      clearDraft('fretflow.songDraftEdit')
      setEditSong(null)
      songs.reload()
      meta.reload()
      toast('Alterações confirmadas pela base de dados.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async (song: Song, next: SongStatus) => {
    try {
      await patch(`/songs/${song.id}/status`, { status: next, previousStatus: song.status })
      songs.reload()
      meta.reload()
      toast(`«${song.title}» → ${SONG_STATUS_LABEL[next]}`, 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const toggleFavorite = async (song: Song) => {
    try {
      await patch(`/songs/${song.id}/favorite`, { isFavorite: !song.is_favorite })
      songs.reload()
      toast(song.is_favorite ? 'Removida dos favoritos.' : 'Adicionada aos favoritos.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const confirmDelete = async () => {
    if (!deleteSong) return
    setBusy(true)
    try {
      await del(`/songs/${deleteSong.id}`)
      toast(`«${deleteSong.title}» eliminada.`, 'success')
      setDeleteSong(null)
      songs.reload()
      meta.reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const list = songs.data?.songs ?? []

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>A Minha Música</h1>
          <p>
            Biblioteca pessoal guardada em PostgreSQL. Adiciona qualquer música manualmente — não depende de catálogos externos.
          </p>
        </div>
        <div className="page-head-actions">
          <button className="btn primary" onClick={() => setCreateOpen(true)}>
            <Icon name="plus" size={16} /> Adicionar música
          </button>
        </div>
      </div>

      <div className="grid four">
        {(['known', 'learning', 'want', 'paused'] as SongStatus[]).map((s) => (
          <Card key={s} className="tight hover" style={{ cursor: 'pointer' }}
            onClick={() => updateParam('status', status === s ? null : s)}>
            <div className="row between">
              <div className="stat">
                <span className="value">{meta.data?.byStatus[s] ?? 0}</span>
                <span className="label">{SONG_STATUS_LABEL[s]}</span>
              </div>
              {status === s && <span className="chip accent">filtro</span>}
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="row" style={{ gap: 10, marginBottom: 14 }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Icon name="search" size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--text-3)' }} />
            <input
              className="input" style={{ paddingLeft: 34 }} placeholder="Pesquisar por título, artista, álbum ou acorde"
              value={search} onChange={(e) => updateParam('search', e.target.value)}
            />
          </div>
          <select className="select" style={{ width: 'auto' }} value={sort} onChange={(e) => updateParam('sort', e.target.value)}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <button className={`btn ${favorite ? 'primary' : ''}`} onClick={() => updateParam('favorite', favorite ? null : 'true')}>
            <Icon name="starFill" size={15} /> Favoritas
          </button>
        </div>

        <div className="row" style={{ gap: 6, marginBottom: 12 }}>
          {STATUS_FILTERS.map((f) => (
            <button key={String(f.value)} className={`chip click ${status === f.value ? 'active' : ''}`}
              onClick={() => updateParam('status', f.value)}>{f.label}</button>
          ))}
          {(search || status || favorite) && (
            <button className="chip click" onClick={() => setParams({}, { replace: true })}>Limpar filtros</button>
          )}
        </div>

        {songs.loading && <Loading rows={4} />}

        {!songs.loading && list.length === 0 && (
          <EmptyState
            icon="library"
            title={search || status || favorite ? 'Nenhum resultado' : 'A tua biblioteca está vazia'}
            description={search || status || favorite
              ? 'Nenhuma música corresponde a estes filtros.'
              : 'Começa por adicionar uma música que queiras aprender. Podes registar título, acordes, progressão, tablatura e notas.'}
            action={<button className="btn primary" onClick={() => setCreateOpen(true)}>Adicionar primeira música</button>}
          />
        )}

        <div className="list">
          {list.map((song) => (
            <div key={song.id} className="list-item">
              <Link to={`/songs/${song.id}`} className="cover">
                {song.cover_url ? <img src={song.cover_url} alt="" /> : initials(song.title)}
              </Link>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ gap: 8 }}>
                  <Link to={`/songs/${song.id}`} className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {song.title}
                  </Link>
                  {song.is_favorite && <Icon name="starFill" size={13} style={{ color: 'var(--accent)' }} />}
                </div>
                <div className="sub">
                  {song.artist || 'Sem artista'}
                  {song.difficulty ? ` · dificuldade ${song.difficulty}/5` : ''}
                  {song.practice_seconds ? ` · ${formatDuration(song.practice_seconds)} praticados` : ''}
                  {' · '}{relativeTime(song.updated_at)}
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <select
                  className="select" style={{ width: 'auto', padding: '6px 8px', fontSize: '0.8rem' }}
                  value={song.status}
                  onChange={(e) => void changeStatus(song, e.target.value as SongStatus)}
                  aria-label={`Estado de ${song.title}`}
                >
                  {(Object.keys(SONG_STATUS_LABEL) as SongStatus[]).map((s) => (
                    <option key={s} value={s}>{SONG_STATUS_LABEL[s]}</option>
                  ))}
                </select>
                <button className="btn ghost icon" title="Favorito" onClick={() => void toggleFavorite(song)}>
                  <Icon name={song.is_favorite ? 'starFill' : 'star'} size={16}
                    style={{ color: song.is_favorite ? 'var(--accent)' : undefined }} />
                </button>
                <button className="btn ghost icon" title="Editar" onClick={() => setEditSong(song)}>
                  <Icon name="edit" size={16} />
                </button>
                <button className="btn ghost icon" title="Eliminar" onClick={() => setDeleteSong(song)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); updateParam('new', null) }}
        title="Adicionar música"
        wide
        footer={(
          <>
            <button className="btn" onClick={() => { setCreateOpen(false); updateParam('new', null) }} disabled={busy}>Fechar</button>
            {createMode === 'manual' && (
              <button className="btn primary" onClick={() => void create()} disabled={busy}>
                {busy ? 'A guardar…' : 'Guardar na base de dados'}
              </button>
            )}
          </>
        )}
      >
        <div className="tabs-row">
          <button className={`tab-chip ${createMode === 'catalog' ? 'active' : ''}`} onClick={() => setCreateMode('catalog')}>
            Pesquisar no catálogo
          </button>
          <button className={`tab-chip ${createMode === 'manual' ? 'active' : ''}`} onClick={() => setCreateMode('manual')}>
            Registo manual
          </button>
        </div>
        {createMode === 'catalog' ? (
          <WorkPicker onAdded={(song) => {
            const id = (song as { id?: string } | null)?.id
            setCreateOpen(false)
            updateParam('new', null)
            if (id) void navigate(`/songs/${id}`)
            else songs.reload()
          }} />
        ) : (
          <div ref={formRef}>
            <SongForm initial={emptySongForm()} tuning={defaultInstrument?.tuning ?? null} draftKey="fretflow.songDraft" />
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editSong)}
        onClose={() => setEditSong(null)}
        title={`Editar «${editSong?.title ?? ''}»`}
        wide
        footer={(
          <>
            <button className="btn" onClick={() => setEditSong(null)} disabled={busy}>Cancelar</button>
            <button className="btn primary" onClick={() => void saveEdit()} disabled={busy}>
              {busy ? 'A guardar…' : 'Guardar alterações'}
            </button>
          </>
        )}
      >
        <div ref={formRef}>
          {editSong && (
            <SongForm initial={songToForm(editSong)} tuning={editSong.tuning} draftKey="fretflow.songDraftEdit" />
          )}
        </div>
      </Modal>

      <Confirm
        open={Boolean(deleteSong)}
        title="Eliminar música"
        danger
        busy={busy}
        confirmLabel="Eliminar definitivamente"
        message={(
          <>
            <p>Vais eliminar «{deleteSong?.title}» da biblioteca, incluindo secções, histórico e ficheiros associados.</p>
            <p className="tiny muted">Esta acção é permanente. Se quiseres, exporta uma cópia de segurança primeiro.</p>
          </>
        )}
        onCancel={() => setDeleteSong(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}

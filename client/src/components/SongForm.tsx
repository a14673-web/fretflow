import { useEffect, useMemo, useState } from 'react'
import { TUNINGS } from '@shared/music.mjs'
import { Field, Pills, InfoNote } from './ui'
import { SONG_STATUS_LABEL } from '../lib/format'
import type { Song, SongStatus } from '../lib/types'

export interface SongFormValues {
  title: string
  artist: string
  album: string
  genre: string
  coverUrl: string
  tuning: string
  capo: number
  songKey: string
  bpm: string
  difficulty: number | null
  difficultySource: 'user' | 'estimate' | 'unknown'
  status: SongStatus
  isFavorite: boolean
  chords: string
  progression: string
  rhythm: string
  techniques: string
  notes: string
  sourceUrl: string
}

export function emptySongForm(): SongFormValues {
  return {
    title: '', artist: '', album: '', genre: '', coverUrl: '', tuning: 'standard',
    capo: 0, songKey: '', bpm: '', difficulty: null, difficultySource: 'user', status: 'want',
    isFavorite: false, chords: '', progression: '', rhythm: '', techniques: '', notes: '', sourceUrl: '',
  }
}

export function songToForm(song: Song): SongFormValues {
  const tuningKey = Object.entries(TUNINGS).find(([, t]) => t.notes.join(',') === (song.tuning ?? []).join(','))?.[0]
  return {
    title: song.title,
    artist: song.artist ?? '',
    album: song.album ?? '',
    genre: song.genre ?? '',
    coverUrl: song.cover_url ?? '',
    tuning: tuningKey ?? 'custom',
    capo: song.capo ?? 0,
    songKey: song.song_key ?? '',
    bpm: song.bpm ? String(song.bpm) : '',
    difficulty: song.difficulty,
    difficultySource: song.difficulty_source,
    status: song.status,
    isFavorite: song.is_favorite,
    chords: (song.chords ?? []).join(', '),
    progression: song.progression ?? '',
    rhythm: song.rhythm ?? '',
    techniques: (song.techniques ?? []).join(', '),
    notes: song.notes ?? '',
    sourceUrl: song.source_url ?? '',
  }
}

export function formToPayload(form: SongFormValues, currentTuning: string[] | null) {
  const tuning = form.tuning === 'custom'
    ? (currentTuning ?? TUNINGS.standard.notes)
    : TUNINGS[form.tuning]?.notes ?? TUNINGS.standard.notes
  return {
    title: form.title,
    artist: form.artist,
    album: form.album,
    coverUrl: form.coverUrl,
    genre: form.genre,
    tuning,
    capo: Number(form.capo) || 0,
    songKey: form.songKey,
    bpm: form.bpm ? Number(form.bpm) : null,
    difficulty: form.difficulty,
    difficultySource: form.difficulty ? form.difficultySource : 'unknown',
    status: form.status,
    isFavorite: form.isFavorite,
    chords: splitList(form.chords),
    progression: form.progression,
    rhythm: form.rhythm,
    techniques: splitList(form.techniques),
    notes: form.notes,
    sourceUrl: form.sourceUrl,
  }
}

function splitList(value: string): string[] {
  return value.split(',').map((v) => v.trim()).filter(Boolean)
}

const DRAFT_KEY = 'fretflow.songDraft'

export function SongForm({
  initial, tuning, draftKey = DRAFT_KEY, identityLocked = false,
}: { initial: SongFormValues; tuning?: string[] | null; draftKey?: string; identityLocked?: boolean }) {
  const [form, setForm] = useState<SongFormValues>(initial)
  const [draftRestored, setDraftRestored] = useState(false)

  // Rascunho local: protege texto escrito quando não há ligação. Nunca é
  // apresentado como guardado — só o backend confirma a gravação.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey)
      if (raw && !draftRestored) {
        const parsed = JSON.parse(raw) as { form: SongFormValues; savedAt: string }
        if (parsed.form?.title) {
          setForm(parsed.form)
          setDraftRestored(true)
        }
      }
    } catch { /* rascunho corrompido é ignorado */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      try { localStorage.setItem(draftKey, JSON.stringify({ form, savedAt: new Date().toISOString() })) } catch { /* quota */ }
    }, 700)
    return () => clearTimeout(timer)
  }, [form, draftKey])

  const set = <K extends keyof SongFormValues>(key: K, value: SongFormValues[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const tuningOptions = useMemo(
    () => Object.entries(TUNINGS)
      .filter(([, t]) => t.strings === 6 || t.strings === 12)
      .map(([id, t]) => ({ value: id, label: t.name })),
    [],
  )

  return (
    <div data-song-form>
      <input type="hidden" data-form-state={JSON.stringify(form)} />
      <div className="form-grid">
        {identityLocked ? (
          <>
            <Field label="Título">
              <div className="input" style={{ opacity: 0.75, display: 'flex', alignItems: 'center' }}>{form.title || '—'}</div>
            </Field>
            <Field label="Artista">
              <div className="input" style={{ opacity: 0.75, display: 'flex', alignItems: 'center' }}>{form.artist || '—'}</div>
            </Field>
            <Field label="Álbum">
              <div className="input" style={{ opacity: 0.75, display: 'flex', alignItems: 'center' }}>{form.album || '—'}</div>
            </Field>
          </>
        ) : (
          <>
            <Field label="Título *">
              <input className="input" value={form.title} onChange={(e) => set('title', e.target.value)} required placeholder="Nome da música" />
            </Field>
            <Field label="Artista">
              <input className="input" value={form.artist} onChange={(e) => set('artist', e.target.value)} placeholder="Intérprete ou compositor" />
            </Field>
            <Field label="Álbum">
              <input className="input" value={form.album} onChange={(e) => set('album', e.target.value)} />
            </Field>
          </>
        )}
        <Field label="Género">
          <input className="input" value={form.genre} onChange={(e) => set('genre', e.target.value)} placeholder="Rock, Folk, Blues…" />
        </Field>
      </div>

      <Field label="Estado de aprendizagem">
        <Pills
          allowEmpty={false}
          value={form.status}
          onChange={(v) => v && set('status', v)}
          options={(Object.keys(SONG_STATUS_LABEL) as SongStatus[]).map((s) => ({ value: s, label: SONG_STATUS_LABEL[s] }))}
        />
      </Field>

      <div className="form-grid">
        <Field label="Afinação" hint={form.tuning === 'custom' ? 'Mantém a afinação actual da música.' : undefined}>
          <select className="select" value={form.tuning} onChange={(e) => set('tuning', e.target.value)}>
            {tuningOptions.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            <option value="custom">Personalizada (manter actual)</option>
          </select>
        </Field>
        <Field label="Capotraste (casa)">
          <input className="input" type="number" min={0} max={12} value={form.capo}
            onChange={(e) => set('capo', Number(e.target.value))} />
        </Field>
        <Field label="Tonalidade">
          <input className="input" value={form.songKey} onChange={(e) => set('songKey', e.target.value)} placeholder="Ex.: Am, D, G" />
        </Field>
        <Field label="BPM">
          <input className="input" type="number" min={20} max={320} value={form.bpm}
            onChange={(e) => set('bpm', e.target.value)} placeholder="Ex.: 96" />
        </Field>
      </div>

      <Field label="Dificuldade" hint="Só registes o que sabes: se não tiveres a certeza, deixa em branco.">
        <div className="row" style={{ gap: 6 }}>
          {[1, 2, 3, 4, 5].map((d) => (
            <button key={d} className={`chip click ${form.difficulty === d ? 'active' : ''}`}
              onClick={() => set('difficulty', form.difficulty === d ? null : d)}>{d}</button>
          ))}
          {form.difficulty && (
            <select className="select" style={{ width: 'auto' }} value={form.difficultySource}
              onChange={(e) => set('difficultySource', e.target.value as SongFormValues['difficultySource'])}>
              <option value="user">Avaliação minha</option>
              <option value="estimate">Estimativa</option>
              <option value="unknown">Desconhecida</option>
            </select>
          )}
        </div>
      </Field>

      <div className="form-grid">
        <Field label="Acordes usados" hint="Separa por vírgulas: Am, C, G">
          <input className="input" value={form.chords} onChange={(e) => set('chords', e.target.value)} placeholder="Am, C, D, F" />
        </Field>
        <Field label="Técnicas" hint="Barré, dedilhado, bendings…">
          <input className="input" value={form.techniques} onChange={(e) => set('techniques', e.target.value)} />
        </Field>
      </div>

      <Field label="Progressão">
        <input className="input" value={form.progression} onChange={(e) => set('progression', e.target.value)}
          placeholder="Ex.: Am – C – D – F (verso)" />
      </Field>
      <Field label="Ritmo / levada">
        <input className="input" value={form.rhythm} onChange={(e) => set('rhythm', e.target.value)}
          placeholder="Ex.: arpejo 6/8, colcheias com palm mute" />
      </Field>

      <Field label="Observações pessoais">
        <textarea className="textarea" value={form.notes} onChange={(e) => set('notes', e.target.value)}
          placeholder="O que já dominas, o que está difícil, onde erraste…" />
      </Field>

      <div className="form-grid">
        <Field label="Link oficial / partitura">
          <input className="input" value={form.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} placeholder="https://…" />
        </Field>
        <Field label="Capa (URL da imagem)">
          <input className="input" value={form.coverUrl} onChange={(e) => set('coverUrl', e.target.value)} placeholder="https://…" />
        </Field>
      </div>

      <label className="checkbox" style={{ marginBottom: 12 }}>
        <input type="checkbox" checked={form.isFavorite} onChange={(e) => set('isFavorite', e.target.checked)} />
        Marcar como favorita
      </label>

      {tuning && (
        <InfoNote>
          Afinação do instrumento: {tuning.join(' · ')}. Se escolheres «Personalizada», esta música mantém a afinação que já tinha.
        </InfoNote>
      )}
      {draftRestored && (
        <div className="chip warn" style={{ marginTop: 10 }}>
          Rascunho local restaurado — ainda não está na base de dados até guardares.
        </div>
      )}
    </div>
  )
}

/** Extrai os valores actuais do formulário (o componente mantém o estado internamente). */
export function readFormState(container: HTMLElement | null): SongFormValues | null {
  const hidden = container?.querySelector<HTMLInputElement>('[data-form-state]')
  if (!hidden?.dataset.formState) return null
  try { return JSON.parse(hidden.dataset.formState) as SongFormValues } catch { return null }
}

export function clearDraft(draftKey = DRAFT_KEY) {
  try { localStorage.removeItem(draftKey) } catch { /* ignore */ }
}

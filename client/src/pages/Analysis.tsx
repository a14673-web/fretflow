import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { del, get, getCsrf, post } from '../lib/api'
import { errorMessage, useApp } from '../lib/store'
import { Card, CardTitle, Field, InlineError, InfoNote, Loading } from '../components/ui'

/* ─────────────────────────────────────────────────────────── tipos ── */

type Confidence = 'alta' | 'média' | 'baixa' | null

type ChordSegment = {
  start: number
  end: number
  chord: string
  root: string | null
  quality: string | null
  notes: string[]
  confidence: Confidence
  confidenceScore: number
  basis: string
}

type AnalysisResult = {
  key: { name: string; confidence: Confidence; confidenceScore: number | null; margin: number | null; candidates: { key: string; score: number }[] }
  tempo: {
    bpm: number | null
    confidence: Confidence
    meter: string | null
    meterInfo?: { assumed?: boolean; note?: string | null; confidenceScore?: number } | null
    beats: number[]
    changes: { at: number; from: number; to: number }[]
    segments: { start: number; end: number | null; bpm: number }[]
  }
  chords: ChordSegment[]
  sections: { start: number; end: number; label: string; confidence?: Confidence }[]
  suggestions: { kind: string; label: string; pattern: string[]; subdivision: number; note: string; basis: string }[]
  confidence: Record<string, Confidence>
  limitations: string[]
  method: string
  engineVersion: string
  reviewed: { at: string; note: string | null } | null
}

type Job = {
  id: string
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  progress: number
  stage: string | null
  error: string | null
  audio: { filename?: string; durationSec?: number; sampleRate?: number; channels?: number; format?: string }
  createdAt: string
  finishedAt: string | null
  reviewedAt: string | null
  basis: string
  result: AnalysisResult | null
  summary?: { bpm: number | null; key: string | null; meter: string | null } | null
}

type Position = {
  label: string
  frets: number[]
  fingers: number[]
  barres: { fret: number; toString: number; fromString: number }[]
  baseFret: number
  difficulty: number
  transitionCost: number | null
  easeScore: number
  rank: number
  reason: string
}

type Fingerings = {
  chords: { chord: string; available: boolean; positions: Position[]; reason?: string; catalogueNotes?: string[] }[]
  capo: number
  notes: string[]
}

const STATUS_LABEL: Record<Job['status'], string> = {
  queued: 'Em fila',
  running: 'A analisar',
  done: 'Concluída',
  failed: 'Falhou',
  cancelled: 'Cancelada',
}

function chipClass(level: Confidence | undefined) {
  if (level === 'alta') return 'pill pill-easy'
  if (level === 'média') return 'pill pill-mid'
  return 'pill pill-muted'
}

function mmss(sec: number) {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/* ─────────────────────────────────────────────── diagrama de acorde ── */

function ChordDiagram({ position, chord }: { position: Position; chord: string }) {
  const strings = 6
  const frets = 5
  const width = 104
  const height = 128
  const left = 16
  const top = 18
  const gapX = (width - left - 12) / (strings - 1)
  const gapY = (height - top - 16) / frets
  const minFret = Math.max(1, position.baseFret || 1)
  return (
    <svg width={width} height={height} role="img" aria-label={`${chord}, ${position.label}`}>
      <title>{`${chord} — ${position.label}`}</title>
      {Array.from({ length: frets + 1 }).map((_, i) => (
        <line key={`f${i}`} x1={left} x2={width - 12} y1={top + i * gapY} y2={top + i * gapY}
          stroke="var(--line)" strokeWidth={i === 0 && minFret === 1 ? 3 : 1} />
      ))}
      {Array.from({ length: strings }).map((_, i) => (
        <line key={`s${i}`} x1={left + i * gapX} x2={left + i * gapX} y1={top} y2={height - 16}
          stroke="var(--line)" strokeWidth={1} />
      ))}
      {position.frets.map((fret, i) => {
        const x = left + i * gapX
        if (fret < 0) {
          return <text key={`x${i}`} x={x} y={top - 6} fontSize={9} fill="var(--text-3)" textAnchor="middle">×</text>
        }
        if (fret === 0) {
          return <circle key={`o${i}`} cx={x} cy={top - 8} r={3} fill="none" stroke="var(--text-2)" strokeWidth={1.4} />
        }
        const relative = fret - minFret + 1
        const y = top + (relative - 0.5) * gapY
        const finger = position.fingers?.[i] ?? 0
        return (
          <g key={`d${i}`}>
            <circle cx={x} cy={y} r={7} fill="var(--accent)" opacity={0.92} />
            {finger > 0 && (
              <text x={x} y={y + 3} fontSize={8} fontWeight={700} textAnchor="middle" fill="#101318">{finger}</text>
            )}
          </g>
        )
      })}
      {position.barres?.map((b, i) => {
        const from = Math.min(b.fromString, b.toString) - 1
        const to = Math.max(b.fromString, b.toString) - 1
        const y = top + (b.fret - minFret + 0.5) * gapY
        return (
          <line key={`b${i}`} x1={left + from * gapX} x2={left + to * gapX} y1={y} y2={y}
            stroke="var(--accent)" strokeWidth={7} strokeLinecap="round" opacity={0.85} />
        )
      })}
      {minFret > 1 && (
        <text x={4} y={top + gapY * 0.7} fontSize={9} fill="var(--text-3)">{minFret}ª</text>
      )}
      <text x={width / 2} y={height - 2} fontSize={9} fill="var(--text-3)" textAnchor="middle">
        {position.label.length > 18 ? `${position.label.slice(0, 17)}…` : position.label}
      </text>
    </svg>
  )
}

/* ────────────────────────────────────────────── descodificar áudio ── */

const TARGET_RATE = 22050

/** Descodifica no dispositivo do utilizador e devolve PCM Int16 mono a 22 050 Hz. */
async function decodeToPcm(file: File): Promise<{ pcm: Int16Array; sampleRate: number; durationSec: number }> {
  const arrayBuffer = await file.arrayBuffer()
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0))
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * TARGET_RATE), TARGET_RATE)
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start()
    const rendered = await offline.startRendering()
    const mono = rendered.getChannelData(0)
    // rejeitar o que for praticamente silêncio antes de gastar servidor
    let peak = 0
    for (let i = 0; i < mono.length; i += 1) peak = Math.max(peak, Math.abs(mono[i]))
    if (peak < 0.005) throw new Error('O ficheiro parece estar em silêncio.')
    const pcm = new Int16Array(mono.length)
    for (let i = 0; i < mono.length; i += 1) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(mono[i] * 32767)))
    return { pcm, sampleRate: TARGET_RATE, durationSec: rendered.duration }
  } finally {
    void ctx.close?.()
  }
}

/* ─────────────────────────────────────────────────── página ── */

export function AnalysisPage() {
  const [params, setParams] = useSearchParams()
  const { toast } = useApp()
  const [job, setJob] = useState<Job | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [fingerings, setFingerings] = useState<Fingerings | null>(null)
  const [capo, setCapo] = useState(0)
  const [selectedChord, setSelectedChord] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const targetId = params.get('targetId') ?? undefined

  const loadJobs = useCallback(() => {
    get<{ jobs: Job[] }>('/analysis/jobs')
      .then((res) => setJobs(res.jobs))
      .catch(() => setJobs([]))
  }, [])

  useEffect(() => { loadJobs() }, [loadJobs])

  const openJob = useCallback(async (id: string) => {
    setError(null)
    try {
      const res = await get<{ job: Job }>(`/analysis/jobs/${id}`)
      setJob(res.job)
      setParams((prev) => { const next = new URLSearchParams(prev); next.set('job', id); return next }, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [setParams])

  // abrir o trabalho indicado no URL
  useEffect(() => {
    const id = params.get('job')
    if (id && (!job || job.id !== id)) void openJob(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // progresso
  useEffect(() => {
    if (!job || !['queued', 'running'].includes(job.status)) return
    const timer = window.setInterval(async () => {
      try {
        const res = await get<{ job: Job }>(`/analysis/jobs/${job.id}`)
        setJob(res.job)
        if (res.job.status === 'done') { loadJobs(); toast('Análise concluída.', 'success') }
        if (res.job.status === 'failed') { setError(res.job.error ?? 'A análise falhou.') }
      } catch { /* continua a tentar */ }
    }, 1200)
    return () => window.clearInterval(timer)
  }, [job, loadJobs, toast])

  const chordNames = useMemo(
    () => [...new Set((job?.result?.chords ?? []).map((c) => c.chord).filter((c) => c && c !== 'N'))],
    [job],
  )

  useEffect(() => {
    if (!chordNames.length) { setFingerings(null); return }
    let alive = true
    get<Fingerings>(`/analysis/fingerings?chords=${encodeURIComponent(chordNames.join(','))}&capo=${capo}`)
      .then((res) => { if (alive) setFingerings(res) })
      .catch(() => { if (alive) setFingerings(null) })
    return () => { alive = false }
  }, [chordNames, capo])

  const upload = async (file: File) => {
    setError(null)
    setBusy(true)
    setUploading(`A preparar «${file.name}»…`)
    try {
      const { pcm, sampleRate, durationSec } = await decodeToPcm(file)
      setUploading(`A enviar ${mmss(durationSec)} de áudio…`)
      const query = new URLSearchParams({
        format: 'pcm16', sampleRate: String(sampleRate), channels: '1', filename: file.name,
      })
      if (targetId) { query.set('targetId', targetId); query.set('targetKind', 'recording') }
      const res = await fetch(`/api/analysis/jobs?${query.toString()}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-CSRF-Token': getCsrf() ?? '',
        },
        body: pcm.buffer as ArrayBuffer,
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw Object.assign(new Error(json?.error ?? `Falha ao enviar (${res.status}).`), { status: res.status })
      setJob(json.job)
      if (json.reused) toast('Este áudio já tinha sido analisado — resultado reaproveitado.', 'info')
      else toast('Análise em fila.', 'success')
      loadJobs()
    } catch (err: any) {
      const msg = err?.status ? errorMessage(err) : err?.message ?? 'Não foi possível ler o áudio.'
      setError(msg)
    } finally {
      setBusy(false)
      setUploading(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const cancel = async () => {
    if (!job) return
    try { await post(`/analysis/jobs/${job.id}/cancel`) ; toast('Análise cancelada.', 'info'); void openJob(job.id) }
    catch (err) { toast(errorMessage(err), 'error') }
  }

  const markReviewed = async () => {
    if (!job) return
    try {
      await post(`/analysis/jobs/${job.id}/review`, { note: 'Revisto na página de análise' })
      toast('Marcada como revista por ti.', 'success')
      void openJob(job.id)
    } catch (err) { toast(errorMessage(err), 'error') }
  }

  const removeJob = async (id: string) => {
    try {
      await del(`/analysis/jobs/${id}`)
      if (job?.id === id) { setJob(null); setParams({}, { replace: true }) }
      loadJobs()
      toast('Análise apagada.', 'success')
    } catch (err) { toast(errorMessage(err), 'error') }
  }

  const result = job?.result ?? null
  const running = job && ['queued', 'running'].includes(job.status)
  const maxBeat = result?.tempo.beats?.length ? Math.max(...result.tempo.beats) : 0

  return (
    <div className="stack fade-in" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <h1>Analisar áudio</h1>
          <p>
            Quando não há acordes nas fontes, o FretFlow analisa um áudio que tu forneças.
            Tudo o que sai daqui é <strong>estimativa</strong> — dizemos sempre o grau de confiança.
          </p>
        </div>
      </div>

      <Card>
        <CardTitle title="Ficheiro de áudio" action={<span className="pill pill-muted">só o teu áudio</span>} />
        <p className="muted" style={{ fontSize: '0.88rem', marginTop: 0 }}>
          O ficheiro é descodificado no teu dispositivo e enviado como amostras mono. O servidor analisa e
          <strong> não guarda o áudio</strong>: só ficam o resultado e uma impressão digital que evita repetir a análise.
        </p>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            ref={fileInput}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aiff"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f) }}
            disabled={busy}
            style={{ display: 'none' }}
            id="audio-file"
          />
          <button className="btn primary" onClick={() => fileInput.current?.click()} disabled={busy}>
            {busy ? 'A preparar…' : 'Escolher ficheiro'}
          </button>
          {uploading && <span className="tiny muted">{uploading}</span>}
          {targetId && <span className="tiny muted">A ligar à gravação {targetId.slice(0, 8)}…</span>}
        </div>
        <p className="tiny muted" style={{ marginBottom: 0 }}>
          Limites: 6 s a 8 min, até 40 MB. Não descarregamos áudio de plataformas: um leitor incorporado
          não é autorização para extrair áudio.
        </p>
      </Card>

      <InlineError message={error} />

      {job && (
        <Card>
          <CardTitle
            title={job.audio?.filename ? `Análise de «${job.audio.filename}»` : 'Análise'}
            action={<span className={`pill ${job.status === 'done' ? 'pill-lib' : 'pill-muted'}`}>{STATUS_LABEL[job.status]}</span>}
          />
          {running && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="row between">
                <span className="tiny muted">{job.stage ?? 'em fila'}</span>
                <span className="tiny muted">{job.progress}%</span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-3)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.max(4, job.progress)}%`, height: '100%', background: 'var(--accent)', transition: 'width 0.4s' }} />
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn tiny" onClick={() => void cancel()}>Cancelar</button>
                <span className="tiny muted">Podes continuar a usar a app — a análise corre numa thread separada.</span>
              </div>
            </div>
          )}

          {job.status === 'failed' && (
            <InfoNote>
              {job.error ?? 'A análise falhou.'} — podes tentar outro ficheiro (WAV funciona sempre; MP3/M4A dependem do navegador).
            </InfoNote>
          )}

          {result && (
            <div className="stack" style={{ gap: 14, marginTop: 12 }}>
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <span className="pill">Tonalidade: {result.key.name}</span>
                <span className={chipClass(result.key.confidence)}>confiança {result.key.confidence ?? '—'}</span>
                <span className="pill">Andamento: {result.tempo.bpm ? `${result.tempo.bpm} BPM` : '—'}</span>
                <span className={chipClass(result.tempo.confidence)}>confiança {result.tempo.confidence ?? '—'}</span>
                <span className="pill" title={result.tempo.meterInfo?.note ?? undefined}>
                  Compasso: {result.tempo.meter ?? '—'}
                  {result.tempo.meterInfo?.assumed ? ' (assumido)' : ''}
                </span>
                <span className="pill">{result.chords.length} acordes estimados</span>
              </div>

              {/* linha temporal */}
              <div>
                <div className="tiny muted" style={{ marginBottom: 4 }}>Batidas estimadas</div>
                <svg viewBox={`0 0 600 34`} width="100%" height={34} preserveAspectRatio="none" role="img" aria-label="Batidas estimadas">
                  {result.tempo.beats.map((t, i) => {
                    const x = maxBeat ? (t / maxBeat) * 590 : 0
                    const strong = i % 4 === 0
                    return <line key={i} x1={x} x2={x} y1={strong ? 4 : 10} y2={30}
                      stroke={strong ? 'var(--accent)' : 'var(--text-3)'} strokeWidth={strong ? 1.6 : 1} />
                  })}
                  {result.tempo.changes.map((c, i) => {
                    const x = maxBeat ? (c.at / maxBeat) * 590 : 0
                    return <circle key={`c${i}`} cx={x} cy={16} r={3} fill="var(--danger, #e2728a)" />
                  })}
                </svg>
                {result.tempo.changes.length > 0 && (
                  <div className="tiny muted">
                    Mudanças de andamento: {result.tempo.changes.map((c) => `${mmss(c.at)} ${c.from}→${c.to} BPM`).join(' · ')}
                  </div>
                )}
              </div>

              {/* acordes */}
              <div>
                <div className="row between" style={{ marginBottom: 6 }}>
                  <div className="tiny muted">Sequência de acordes (estimada)</div>
                  <div className="tiny muted">posições do catálogo, não as da gravação</div>
                </div>
                <div className="chord-strip">
                  {result.chords.map((c, i) => (
                    <button
                      key={`${c.chord}-${i}`}
                      className={`chord-chip ${selectedChord === c.chord ? 'active' : ''}`}
                      onClick={() => setSelectedChord(c.chord === 'N' ? null : c.chord)}
                      title={`${mmss(c.start)}–${mmss(c.end)} · confiança ${c.confidence}`}
                    >
                      <b>{c.chord}</b>
                      <span>{mmss(c.start)}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* posições */}
              {fingerings && (
                <div>
                  <div className="row between" style={{ marginBottom: 8 }}>
                    <div style={{ fontWeight: 600 }}>Posições de guitarra</div>
                    <Field label="Capotraste">
                      <input className="input" type="number" min={0} max={12} value={capo}
                        onChange={(e) => setCapo(Math.max(0, Math.min(12, Number(e.target.value) || 0)))}
                        style={{ width: 72 }} />
                    </Field>
                  </div>
                  <div className="diagram-grid">
                    {fingerings.chords
                      .filter((c) => !selectedChord || c.chord === selectedChord)
                      .map((c) => (
                        <div key={c.chord} className="diagram-cell">
                          <div className="row between" style={{ marginBottom: 2 }}>
                            <b>{c.chord}</b>
                            {c.available
                              ? <span className="tiny muted">dif. {c.positions[0]?.difficulty}/5</span>
                              : <span className="tiny muted">sem posições</span>}
                          </div>
                          {c.available && c.positions[0] ? (
                            <>
                              <ChordDiagram position={c.positions[0]} chord={c.chord} />
                              <div className="tiny muted" style={{ maxWidth: 110 }}>
                                {c.positions[0].reason}
                              </div>
                              {c.positions.length > 1 && (
                                <details>
                                  <summary className="tiny muted">{c.positions.length - 1} alternativa(s)</summary>
                                  <div className="stack" style={{ gap: 6, marginTop: 4 }}>
                                    {c.positions.slice(1).map((p) => (
                                      <div key={p.label}>
                                        <ChordDiagram position={p} chord={c.chord} />
                                        <div className="tiny muted">{p.reason}</div>
                                      </div>
                                    ))}
                                  </div>
                                </details>
                              )}
                            </>
                          ) : (
                            <p className="tiny muted" style={{ maxWidth: 110 }}>{c.reason}</p>
                          )}
                        </div>
                      ))}
                  </div>
                  {fingerings.notes.length > 0 && (
                    <p className="tiny muted" style={{ marginBottom: 0 }}>{fingerings.notes.join(' ')}</p>
                  )}
                </div>
              )}

              {/* sugestões de ritmo */}
              {result.suggestions.map((s) => (
                <div key={s.kind}>
                  <div className="row between">
                    <div style={{ fontWeight: 600 }}>{s.label}</div>
                    <span className="pill pill-muted">sugestão</span>
                  </div>
                  <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    {s.pattern.map((p, i) => (
                      <span key={i} className={`stroke ${p === 'D' ? 'down' : p === 'U' ? 'up' : 'rest'}`}>{p}</span>
                    ))}
                  </div>
                  <p className="tiny muted" style={{ marginBottom: 0 }}>{s.note}</p>
                </div>
              ))}

              {/* secções */}
              {result.sections.length > 0 && (
                <div>
                  <div className="tiny muted" style={{ marginBottom: 4 }}>Secções (agrupamentos, não nomes confirmados)</div>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {result.sections.map((s, i) => (
                      <span key={i} className="pill pill-muted">{s.label} · {mmss(s.start)}–{mmss(s.end)}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* honestidade */}
              <div>
                <div className="tiny muted" style={{ marginBottom: 4 }}>
                  Limitações desta análise ({result.engineVersion})
                </div>
                <ul className="tight-list">
                  {result.limitations.map((l, i) => <li key={i} className="tiny muted">{l}</li>)}
                </ul>
              </div>

              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {job.reviewedAt ? (
                  <span className="pill pill-lib">revista por ti · {new Date(job.reviewedAt).toLocaleString('pt-PT')}</span>
                ) : (
                  <button className="btn tiny" onClick={() => void markReviewed()}>Marcar como revista por mim</button>
                )}
                <button className="btn tiny" onClick={() => void removeJob(job.id)}>Apagar análise</button>
              </div>
              <p className="tiny muted" style={{ margin: 0 }}>
                Base: {result.method} · estado do resultado: estimado por análise automática
                {job.reviewedAt ? ' (depois revisto por ti)' : ''}.
              </p>
            </div>
          )}
        </Card>
      )}

      <Card>
        <CardTitle title="Análises recentes" action={<span className="pill">{jobs.length}</span>} />
        {jobs.length === 0 ? (
          <p className="muted" style={{ fontSize: '0.88rem', margin: 0 }}>Ainda não analisaste nenhum áudio.</p>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            {jobs.map((j) => (
              <div key={j.id} className="row between" style={{ gap: 10 }}>
                <button className="row" style={{ gap: 8, background: 'none', border: 0, color: 'inherit', padding: 0, cursor: 'pointer' }}
                  onClick={() => void openJob(j.id)}>
                  <span className={`pill ${j.status === 'done' ? 'pill-lib' : 'pill-muted'}`}>{STATUS_LABEL[j.status]}</span>
                  <span style={{ fontSize: '0.9rem' }}>{j.audio?.filename ?? 'áudio'}</span>
                  <span className="tiny muted">
                    {j.audio?.durationSec ? mmss(j.audio.durationSec) : ''}
                    {j.summary?.key ? ` · ${j.summary.key}` : ''}
                    {j.summary?.bpm ? ` · ${j.summary.bpm} BPM` : ''}
                  </span>
                </button>
                <div className="row" style={{ gap: 6 }}>
                  {j.reviewedAt && <span className="tiny muted">revista</span>}
                  <button className="btn tiny" onClick={() => void removeJob(j.id)}>Apagar</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle title="De onde pode vir o áudio" />
        <div className="stack" style={{ gap: 6 }}>
          <div className="row between">
            <span style={{ fontSize: '0.9rem' }}>Ficheiro que tu envias (com direito de uso)</span>
            <span className="pill pill-lib">permitido</span>
          </div>
          <div className="row between">
            <span style={{ fontSize: '0.9rem' }}>Descarga de plataformas (YouTube, streaming)</span>
            <span className="pill pill-muted">não é feito</span>
          </div>
        </div>
        <p className="tiny muted" style={{ marginBottom: 0 }}>
          Só se analisam ficheiros que tenhas o direito de usar (gravações tuas, licenciadas ou com
          autorização de quem as fez). Um leitor incorporado não dá autorização para extrair áudio. Se a música não estiver legalmente
          acessível para processamento, a análise fica indisponível.{' '}
          <Link to="/search">Pesquisar fontes identificadas</Link>.
        </p>
      </Card>
    </div>
  )
}

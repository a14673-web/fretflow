import { useEffect, useMemo, useRef, useState } from 'react'
import { useApi } from '../lib/store'
import { Card, CardTitle, Field, InlineError, InfoNote, Loading } from '../components/ui'
import { TabSheet } from '../components/TabSheet'
import { ScoreView } from '../components/ScoreView'
import { BASIS_BADGE, fetchSuggestedTab, uploadScore, type ScoreMeta, type Tab } from '../lib/music'

type SongOption = { id: string; title: string; artist: string | null; chords: string[] }

export function TabsPage() {
  const [tab, setTab] = useState<Tab | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [activeBar, setActiveBar] = useState<number | null>(null)
  const [showScore, setShowScore] = useState(false)
  const [scoreXml, setScoreXml] = useState<string | null>(null)
  const [selectedScore, setSelectedScore] = useState<string | null>(null)
  const [chordsText, setChordsText] = useState('C G Am F')
  const [rhythmId, setRhythmId] = useState('down-4')
  const [tuning, setTuning] = useState('standard')
  const [capo, setCapo] = useState(0)
  const fileInput = useRef<HTMLInputElement | null>(null)

  const scores = useApi<{ scores: ScoreMeta[] }>('/music/scores')
  const rhythms = useApi<{ rhythms: { id: string; name: string; basis: string }[] }>('/music/rhythms')
  const songs = useApi<{ songs: SongOption[] }>('/songs?limit=60')

  const manualChords = useMemo(
    () => chordsText.split(/[\s,]+/).filter(Boolean).slice(0, 64).map((chord) => ({ chord, bars: 1 })),
    [chordsText],
  )

  useEffect(() => {
    if (!selectedScore) { setScoreXml(null); return }
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`/api/music/scores/${selectedScore}/xml`)
        if (!res.ok) throw new Error('Não foi possível obter o MusicXML.')
        const xml = await res.text()
        if (!cancelled) setScoreXml(xml)
      } catch (err: any) {
        if (!cancelled) setError(err.message)
      }
    })()
    return () => { cancelled = true }
  }, [selectedScore])

  const openScoreTab = async (score: ScoreMeta) => {
    setBusy('tab')
    setError(null)
    try {
      const res = await fetch(`/api/music/scores/${score.id}/tab?tuning=${tuning}&capo=${capo}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Não foi possível ler a tablatura.')
      setTab(data.tab)
      setActiveBar(0)
      setSelectedScore(score.id)
      setShowScore(true)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const onUpload = async (file: File) => {
    setBusy('upload')
    setError(null)
    try {
      const data = await uploadScore(file)
      await scores.reload?.()
      setSelectedScore(data.score.id)
      setShowScore(true)
      const res = await fetch(`/api/music/scores/${data.score.id}/tab?tuning=${tuning}&capo=${capo}`)
      const parsed = await res.json()
      if (res.ok) { setTab(parsed.tab); setActiveBar(0) }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const buildSuggested = async (body: Parameters<typeof fetchSuggestedTab>[0]) => {
    setBusy('suggested')
    setError(null)
    try {
      const result = await fetchSuggestedTab({ ...body, rhythmId, tuning, capo })
      setTab(result)
      setActiveBar(0)
      setSelectedScore(null)
      setShowScore(false)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const badge = tab ? BASIS_BADGE[tab.basis] : null

  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card>
        <CardTitle title="Tablaturas e partituras" action={<span className="pill pill-mid">fontes identificadas</span>} />
        <p className="tiny muted" style={{ marginTop: 0 }}>
          Uma tablatura só é apresentada como original quando vem de um ficheiro teu com essa informação.
          Quando não existe, o FretFlow gera um <strong>arranjo sugerido</strong> a partir dos acordes — e diz
          que é isso mesmo. Nunca transforma acordes numa «transcrição original».
        </p>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Ficheiro MusicXML (.musicxml, .xml) ou .mxl">
            <input
              type="file"
              accept=".musicxml,.xml,.mxl,application/xml,application/vnd.recordare.musicxml"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void onUpload(file)
              }}
            />
          </Field>
          <Field label="Afinação">
            <select value={tuning} onChange={(e) => setTuning(e.target.value)}>
              <option value="standard">Standard</option>
              <option value="dropD">Drop D</option>
              <option value="halfStepDown">½ tom abaixo</option>
              <option value="openG">Open G</option>
              <option value="openD">Open D</option>
              <option value="dadgad">DADGAD</option>
            </select>
          </Field>
          <Field label="Capotraste">
            <input type="number" min={0} max={12} value={capo}
              onChange={(e) => setCapo(Math.max(0, Math.min(12, Number(e.target.value) || 0)))} />
          </Field>
          {busy && <span className="tiny muted">a processar…</span>}
          <button className="btn tiny" onClick={() => fileInput.current?.click()}>Escolher ficheiro</button>
          <input ref={fileInput} type="file" hidden accept=".musicxml,.xml,.mxl" onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void onUpload(file)
          }} />
        </div>
        <InlineError message={error} />
      </Card>

      <div className="tabs-layout">
        <Card>
          <CardTitle title="Arranjo sugerido a partir de acordes" action={<span className="pill pill-easy">sugestão</span>} />
          <div className="stack" style={{ gap: 8 }}>
            <Field label="Acordes (na ordem)">
              <input value={chordsText} onChange={(e) => setChordsText(e.target.value)} placeholder="C G Am F" />
            </Field>
            <Field label="Padrão de ritmo">
              <select value={rhythmId} onChange={(e) => setRhythmId(e.target.value)}>
                {(rhythms.data?.rhythms ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
            <button className="btn primary" disabled={!manualChords.length || busy === 'suggested'}
              onClick={() => void buildSuggested({ chords: manualChords, title: 'Arranjo sugerido' })}>
              Gerar tablatura de acompanhamento
            </button>
            <div className="stack" style={{ gap: 4 }}>
              <span className="tiny muted">Ou a partir de uma música tua:</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {(songs.data?.songs ?? []).filter((s) => s.chords?.length).slice(0, 6).map((song) => (
                  <button key={song.id} className="btn tiny"
                    onClick={() => void buildSuggested({ songId: song.id })}>
                    {song.title}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardTitle title="Partituras que carregaste" action={<span className="tiny muted">{scores.data?.scores.length ?? 0}</span>} />
          {scores.loading && <Loading rows={2} />}
          <div className="stack" style={{ gap: 6 }}>
            {(scores.data?.scores ?? []).map((score) => (
              <div key={score.id} className="row between" style={{ gap: 8 }}>
                <div className="stack" style={{ gap: 1 }}>
                  <strong style={{ fontSize: '0.92rem' }}>{score.score_meta?.title ?? score.name}</strong>
                  <span className="tiny muted">
                    {score.score_meta?.composer ?? 'autor não indicado'} ·
                    {' '}{score.score_meta?.measures ?? '?'} compassos ·
                    {' '}{score.has_tab ? 'com tablatura no ficheiro' : 'sem tablatura no ficheiro'}
                  </span>
                </div>
                <button className="btn tiny" onClick={() => void openScoreTab(score)}>Abrir</button>
              </div>
            ))}
            {scores.data && !scores.data.scores.length && (
              <p className="tiny muted">
                Ainda não carregaste nenhuma partitura. Usa o campo acima: o ficheiro fica só na tua conta.
              </p>
            )}
          </div>
          <InfoNote>
            Formatos aceites: MusicXML e MXL (ZIP com MusicXML). PDF e imagens não são lidos como notação —
            não se inventa notação a partir de uma imagem.
          </InfoNote>
        </Card>
      </div>

      {tab && (
        <Card>
          <CardTitle
            title={tab.title}
            action={badge && <span className={`pill ${badge.tone}`}>{badge.label}</span>}
          />
          <p className="tiny muted" style={{ marginTop: 0 }}>{tab.basisLabel}.</p>
          <div className="row between" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn tiny" onClick={() => setActiveBar((b) => Math.max(0, (b ?? 0) - 1))}>← anterior</button>
              <button className="btn tiny" onClick={() => setActiveBar((b) => Math.min(tab.barCount - 1, (b ?? 0) + 1))}>seguinte →</button>
              <span className="tiny muted">compasso {(activeBar ?? 0) + 1} / {tab.barCount}</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn tiny" onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.2) * 10) / 10))}>− zoom</button>
              <span className="tiny muted">{Math.round(zoom * 100)}%</span>
              <button className="btn tiny" onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.2) * 10) / 10))}>+ zoom</button>
              {selectedScore && (
                <button className="btn tiny" onClick={() => setShowScore((v) => !v)}>
                  {showScore ? 'esconder partitura' : 'ver partitura'}
                </button>
              )}
            </div>
          </div>
          <TabSheet tab={tab} zoom={zoom} activeBar={activeBar} showStrokes={tab.basis === 'suggested-arrangement'}
            onBarClick={(bar) => setActiveBar(bar.index)} />
          {tab.limitations.length > 0 && (
            <ul className="tight-list" style={{ marginTop: 8 }}>
              {tab.limitations.map((line) => <li key={line} className="tiny muted">{line}</li>)}
            </ul>
          )}
          {showScore && scoreXml && (
            <ScoreView xml={scoreXml} zoom={zoom} title={tab.title} />
          )}
        </Card>
      )}
    </div>
  )
}

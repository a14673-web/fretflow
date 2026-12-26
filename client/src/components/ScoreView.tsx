import { useEffect, useRef, useState } from 'react'

/**
 * Notação convencional com OpenSheetMusicDisplay (OSMD).
 *
 * O OSMD é carregado só quando há uma partitura para mostrar (import dinâmico),
 * para não pesar o arranque da aplicação. Se o motor não conseguir desenhar o
 * ficheiro, diz-se o motivo — não se mostra uma pauta em branco a fingir.
 */
export function ScoreView({
  xml,
  zoom = 1,
  title,
}: {
  xml: string | null
  zoom?: number
  title?: string
}) {
  const host = useRef<HTMLDivElement | null>(null)
  const osmdRef = useRef<any>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!xml) { setStatus('idle'); return }
    setStatus('loading')
    setError(null)
    ;(async () => {
      try {
        const mod: any = await import('opensheetmusicdisplay')
        if (cancelled || !host.current) return
        const OpenSheetMusicDisplay = mod.OpenSheetMusicDisplay ?? mod.default?.OpenSheetMusicDisplay
        if (!OpenSheetMusicDisplay) throw new Error('OpenSheetMusicDisplay não disponível neste pacote.')
        const osmd = new OpenSheetMusicDisplay(host.current, {
          autoResize: true,
          drawTitle: true,
          drawComposer: true,
          backend: 'svg',
          drawingParameters: 'compacttight',
        })
        osmdRef.current = osmd
        await osmd.load(xml)
        osmd.Zoom = zoom
        osmd.render()
        if (!cancelled) setStatus('ready')
      } catch (err: any) {
        if (!cancelled) {
          setStatus('error')
          setError(err?.message ?? 'Não foi possível desenhar a partitura.')
        }
      }
    })()
    return () => { cancelled = true }
  }, [xml])

  useEffect(() => {
    const osmd = osmdRef.current
    if (!osmd || status !== 'ready') return
    try {
      osmd.Zoom = zoom
      osmd.render()
    } catch { /* zoom falhou: mantém o desenho anterior */ }
  }, [zoom, status])

  if (!xml) return null

  return (
    <div className="score-view">
      <div className="tab-toolbar">
        <span className="pill pill-lib">Notação convencional (MusicXML)</span>
        {title && <span className="tiny muted">{title}</span>}
        {status === 'loading' && <span className="tiny muted">a preparar notação…</span>}
        {status === 'ready' && <span className="tiny muted">desenhado com OpenSheetMusicDisplay</span>}
      </div>
      {status === 'error' && (
        <div className="inline-error">
          {error} — a tablatura e os metadados continuam disponíveis acima.
        </div>
      )}
      <div className="score-host" ref={host} style={{ opacity: status === 'ready' ? 1 : 0.4 }} />
    </div>
  )
}

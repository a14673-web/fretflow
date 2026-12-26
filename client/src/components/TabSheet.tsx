import { useMemo, useRef, useState } from 'react'
import type { Tab, TabBar } from '../lib/music'

/**
 * Tablatura de seis cordas em SVG.
 * - cordas numeradas de 1 (aguda, topo) a 6 (grave, fundo), como nas tablaturas impressas;
 * - divisórias por tempo e por compasso;
 * - técnicas vindas do ficheiro (h, p, s, b, ~) — nunca inventadas;
 * - repetições e casas assinaladas;
 * - zoom, navegação por compasso e clique para saltar.
 */
export function TabSheet({
  tab,
  zoom = 1,
  activeBar = null,
  showStrokes = false,
  onBarClick,
}: {
  tab: Tab
  zoom?: number
  activeBar?: number | null
  showStrokes?: boolean
  onBarClick?: (bar: TabBar) => void
}) {
  const scroller = useRef<HTMLDivElement | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const geometry = useMemo(() => {
    const strings = tab.strings || 6
    const base = 128 * zoom          // largura legível por compasso
    const beatGap = base / (tab.time.beats || 4)
    const stringGap = 15 * zoom
    const top = 30 * zoom
    const bars = tab.bars
    const perRow = Math.max(1, Math.floor(880 / (base + 26)))
    const rows = Math.ceil(bars.length / perRow)
    const width = 60 + perRow * (base + 26)
    const height = top + rows * (strings * stringGap + 36 * zoom) + 22
    const positionOfBar = (index: number) => {
      const row = Math.floor(index / perRow)
      const column = index % perRow
      const x = 34 + column * (base + 26)
      const y = top + row * (strings * stringGap + 36 * zoom)
      return { x, y }
    }
    return { strings, base, beatGap, stringGap, width, height, positionOfBar }
  }, [tab, zoom])

  const { strings, base, beatGap, stringGap, width, height, positionOfBar } = geometry

  return (
    <div className="tab-view">
      <div className="tab-toolbar">
        <span className="tiny muted">Afinação: {tab.tuningNotes.slice().reverse().join(' ') || tab.tuning}</span>
        {tab.capo > 0 && <span className="pill pill-mid">Capotraste {tab.capo}ª</span>}
        <span className="pill">{tab.time.beats}/{tab.time.beatType}</span>
        {tab.tempoBpm && <span className="pill">{tab.tempoBpm} BPM</span>}
        <span className="tiny muted">{tab.barCount} compassos</span>
        {tab.repeats.length > 0 && (
          <span className="pill pill-mid">
            repetição: {tab.repeats.map((r) => `${r.fromBar}–${r.toBar ?? '?'} ×${r.times}`).join(', ')}
          </span>
        )}
      </div>

      <div className="tab-scroll" ref={scroller} tabIndex={0} aria-label="Tablatura">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
          aria-label={`Tablatura de ${tab.title}`}>
          {tab.bars.map((bar) => {
            const { x, y } = positionOfBar(bar.index)
            const isActive = activeBar === bar.index
            const isHover = hover === bar.index
            const rowBottom = y + (strings - 1) * stringGap
            return (
              <g
                key={bar.index}
                onClick={() => onBarClick?.(bar)}
                onMouseEnter={() => setHover(bar.index)}
                onMouseLeave={() => setHover(null)}
                style={{ cursor: onBarClick ? 'pointer' : 'default', color: 'var(--text-3, #8b939e)' }}
              >
                {(isActive || isHover) && (
                  <rect x={x - 6} y={y - 18} width={base + 18} height={rowBottom - y + 30}
                    fill={isActive ? 'var(--accent-soft, rgba(255,170,60,0.18))' : 'rgba(127,127,127,0.10)'} rx={6} />
                )}
                {bar.chordName && (
                  <text x={x + base / 2} y={y - 8} fontSize={9 * zoom} textAnchor="middle" fill="var(--text-2)">
                    {bar.chordName}
                  </text>
                )}
                {Array.from({ length: strings }, (_, s) => (
                  <line key={s} x1={x} x2={x + base} y1={y + s * stringGap} y2={y + s * stringGap}
                    stroke="currentColor" strokeOpacity={s === 0 || s === strings - 1 ? 0.85 : 0.55}
                    strokeWidth={s === 0 || s === strings - 1 ? 1.3 : 0.9} />
                ))}
                {Array.from({ length: (tab.time.beats || 4) - 1 }, (_, b) => (
                  <line key={b} x1={x + (b + 1) * beatGap} x2={x + (b + 1) * beatGap} y1={y}
                    y2={rowBottom} stroke="currentColor" strokeOpacity={0.3} strokeWidth={0.5} strokeDasharray="2 4" />
                ))}
                <line x1={x} x2={x} y1={y - 3} y2={rowBottom + 3} stroke="currentColor" strokeOpacity={0.95} strokeWidth={1.2} />
                <line x1={x + base} x2={x + base} y1={y - 3} y2={rowBottom + 3} stroke="currentColor" strokeOpacity={0.95} strokeWidth={1.2} />
                <text x={x + 3} y={y - 10} fontSize={7 * zoom} fill="currentColor" opacity={0.8}>{bar.number}</text>

                {bar.events.map((event, i) => {
                  if (event.fret == null || event.string == null) {
                    if (event.unplayable) {
                      return (
                        <text key={`u${i}`} x={x + event.startBeats * beatGap + 6} y={y + 4}
                          fontSize={7 * zoom} fill="var(--danger, #e5645a)">
                          fora
                        </text>
                      )
                    }
                    return null
                  }
                  const cx = x + event.startBeats * beatGap + (event.stroke === 'U' ? beatGap * 0.5 : 0)
                  const cy = y + (event.string - 1) * stringGap
                  const tech = techniqueMark(event.techniques)
                  return (
                    <g key={`${bar.index}-${i}`}>
                      <circle cx={cx} cy={cy} r={6.6 * zoom} fill="var(--surface, #12141a)" stroke="currentColor" strokeOpacity={0.35} strokeWidth={0.6} />
                      <text x={cx} y={cy + 2.9 * zoom} fontSize={8.5 * zoom} textAnchor="middle"
                        fill={event.accent ? 'var(--accent)' : 'var(--text)'} fontWeight={event.accent ? 700 : 500}>
                        {event.fret}
                      </text>
                      {tech && (
                        <text x={cx + 7 * zoom} y={cy - 4 * zoom} fontSize={6.5 * zoom} fill="var(--text-3)">{tech}</text>
                      )}
                      {showStrokes && event.stroke && (
                        <text x={cx} y={cy + (event.stroke === 'U' ? -9 : 12) * zoom} fontSize={7 * zoom}
                          textAnchor="middle" fill={event.accent ? 'var(--accent)' : 'var(--text-3)'}>
                          {event.stroke === 'D' ? '↓' : '↑'}
                        </text>
                      )}
                    </g>
                  )
                })}

                {bar.rests.filter((r) => r.stroke === undefined || r.stroke === null).map((rest, i) => (
                  <g key={`r${i}`}>
                    <rect x={x + rest.startBeats * beatGap + beatGap * 0.25}
                      y={y + ((strings - 1) / 2 - 0.5) * stringGap - 3}
                      width={beatGap * 0.5} height={7} rx={1.5} fill="none"
                      stroke="var(--text-3)" strokeWidth={0.7} />
                    <text x={x + rest.startBeats * beatGap + beatGap * 0.75} y={y + ((strings - 1) / 2) * stringGap + 8}
                      fontSize={6 * zoom} textAnchor="middle" fill="var(--text-3)">pausa</text>
                  </g>
                ))}

                {bar.endings.filter((e) => e.number).map((ending, i) => (
                  <g key={`e${i}`}>
                    <rect x={x} y={y - 20} width={base} height={9} fill="none" stroke="var(--text-3)" strokeWidth={0.7} />
                    <text x={x + 3} y={y - 13} fontSize={6.5 * zoom} fill="var(--text-3)">{`${ending.number}.`}</text>
                  </g>
                ))}
              </g>
            )
          })}
        </svg>
      </div>
      <div className="row between tiny muted" style={{ marginTop: 4 }}>
        <span>Desliza para os lados para veres os compassos seguintes.</span>
        <span>cordas: 1 = aguda · 6 = grave</span>
      </div>
    </div>
  )
}

function techniqueMark(techniques: string[] | undefined) {
  if (!techniques || !techniques.length) return null
  const marks: Record<string, string> = {
    'hammer-on': 'h', 'pull-off': 'p', slide: 's', bend: 'b', vibrato: '~',
    harmonic: '◇', tapping: 't', trill: 'tr',
  }
  return techniques.map((t) => marks[t] ?? '').join('')
}

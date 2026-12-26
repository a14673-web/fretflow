import type { ChordPosition } from '../lib/types'

/** Diagrama vertical de acorde. Corda 1 (aguda) à direita, como nos métodos impressos. */
export function ChordDiagram({
  position, size = 150, showNotes = false,
}: { position: ChordPosition; size?: number; showNotes?: boolean }) {
  const strings = position.frets.length
  const frets = position.frets
  const played = frets.filter((f) => f > 0)
  const maxFret = played.length ? Math.max(...played) : 1
  const minFret = played.length ? Math.min(...played) : 1
  const barreFrets = position.barres.map((b) => b.fret).filter((f) => f > 0)
  const lowestPositive = barreFrets.length ? Math.min(...barreFrets) : minFret
  const base = lowestPositive > 1 ? lowestPositive : 1
  const visibleFrets = 5

  const width = size
  const diagramHeight = size * 0.92
  const left = size * 0.14
  const right = size * 0.9
  const top = size * (showNotes ? 0.24 : 0.14)
  const bottom = diagramHeight
  const stringGap = (right - left) / (strings - 1)
  const fretGap = (bottom - top) / visibleFrets

  const xForString = (index: number) => left + index * stringGap // index 0 = corda mais grave (esq.)
  const yForFret = (fret: number) => top + (fret - base + 0.5) * fretGap

  const relativeFret = (fret: number) => fret - base + 1
  const inRange = (fret: number) => fret >= base && relativeFret(fret) <= visibleFrets

  return (
    <svg width={width} height={diagramHeight + 18} viewBox={`0 0 ${width} ${diagramHeight + 18}`} className="diagram"
      role="img" aria-label="Diagrama do acorde">
      {/* pestana */}
      {base === 1 && (
        <rect x={left - 1} y={top - 4} width={right - left + 2} height={4} fill="var(--text)" rx={1.5} />
      )}
      {base > 1 && (
        <text x={left - 6} y={top + fretGap * 0.6} fontSize={size * 0.075} fill="var(--text-2)" textAnchor="end">
          {base}ª
        </text>
      )}
      {/* casas */}
      {Array.from({ length: visibleFrets + 1 }).map((_, i) => (
        <line key={i} x1={left} x2={right} y1={top + i * fretGap} y2={top + i * fretGap}
          stroke="var(--line)" strokeWidth={i === 0 && base === 1 ? 0 : 1} />
      ))}
      {/* cordas */}
      {Array.from({ length: strings }).map((_, i) => (
        <line key={i} x1={xForString(i)} x2={xForString(i)} y1={top} y2={bottom}
          stroke="var(--text-3)" strokeWidth={0.8} opacity={0.7} />
      ))}
      {/* pestanas (barras) */}
      {position.barres.filter((b) => b.fret > 0 && inRange(b.fret)).map((b, i) => {
        const from = 6 - b.fromString // índice: corda 6 → 0
        const to = 6 - b.toString
        const x1 = xForString(Math.min(from, to))
        const x2 = xForString(Math.max(from, to))
        return (
          <rect key={i} x={x1} y={yForFret(b.fret) - fretGap * 0.32} width={Math.max(x2 - x1, 2)}
            height={fretGap * 0.64} rx={fretGap * 0.32} fill="var(--accent)" opacity={0.28} />
        )
      })}
      {/* dedos */}
      {frets.map((fret, i) => {
        if (fret <= 0) {
          const y = top - 9
          const x = xForString(i)
          return fret === 0
            ? <circle key={i} cx={x} cy={y} r={3.1} fill="none" stroke="var(--text-2)" strokeWidth={1.4} />
            : <path key={i} d={`M${x - 3} ${y - 3} L${x + 3} ${y + 3} M${x + 3} ${y - 3} L${x - 3} ${y + 3}`}
                stroke="var(--text-3)" strokeWidth={1.4} strokeLinecap="round" />
        }
        if (!inRange(fret)) return null
        const x = xForString(i)
        const y = yForFret(fret)
        const finger = position.fingers[i]
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={Math.min(fretGap, stringGap) * 0.34} fill="var(--text)" />
            {finger > 0 && (
              <text x={x} y={y + size * 0.026} fontSize={size * 0.068} fontWeight="700"
                fill="var(--bg)" textAnchor="middle">{finger}</text>
            )}
          </g>
        )
      })}
      {/* notas constituintes por corda */}
      {showNotes && position.notes.map((note, i) => {
        const x = xForString(i)
        return note ? (
          <text key={i} x={x} y={diagramHeight + 14} fontSize={size * 0.062} fill="var(--text-2)" textAnchor="middle">
            {note.replace(/\d/, '')}
          </text>
        ) : null
      })}
    </svg>
  )
}

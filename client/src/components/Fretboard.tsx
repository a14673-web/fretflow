import { useMemo } from 'react'
import { noteToMidi, pcName } from '@shared/music.mjs'

export interface FretMark {
  string: number // 1 = corda mais aguda, N = mais grave (como nas tablaturas)
  fret: number // 0 = corda solta
  label?: string
  tone?: 'root' | 'chord' | 'scale' | 'target' | 'muted'
}

const TONE_COLOR: Record<string, string> = {
  root: 'var(--accent)',
  chord: 'var(--accent-2)',
  scale: '#6b7a8c',
  target: '#b9a3ff',
  muted: '#3a434e',
}

/**
 * Braço da guitarra em SVG. Corda 1 (mais aguda) em cima, corda 6 (mais grave)
 * em baixo — a mesma ordem das tablaturas.
 */
export function Fretboard({
  tuning, fretCount = 12, marks = [], showNoteNames = false, height = 190, leftHanded = false,
  onFretClick, dim = false,
}: {
  tuning: string[]
  fretCount?: number
  marks?: FretMark[]
  showNoteNames?: boolean
  height?: number
  leftHanded?: boolean
  onFretClick?: (mark: { string: number; fret: number }) => void
  dim?: boolean
}) {
  const strings = tuning.length
  const nutWidth = 40
  const fretWidth = Math.max(30, Math.min(60, 700 / Math.max(fretCount, 8)))
  const width = nutWidth + fretWidth * fretCount + 18
  const padTop = 24
  const padBottom = 26
  const stringGap = (height - padTop - padBottom) / Math.max(strings - 1, 1)
  const bodyHeight = height

  const openMidis = useMemo(() => tuning.map((t) => noteToMidi(t)), [tuning])

  const xFor = (fret: number) => {
    // corda solta fica à esquerda da pestana
    const raw = fret === 0 ? nutWidth - 14 : nutWidth + fretWidth * (fret - 0.5)
    return leftHanded ? width - raw : raw
  }
  const yFor = (string: number) => padTop + (string - 1) * stringGap

  const fretLines = Array.from({ length: fretCount + 1 }, (_, i) => i)
  const inlays = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24].filter((f) => f <= fretCount)

  return (
    <div className="fretboard-wrap">
      <svg className="fretboard" width={width} height={bodyHeight} role="img" aria-label="Braço da guitarra">
        {/* fundo do braço */}
        <rect
          x={leftHanded ? 0 : nutWidth} y={padTop - 10}
          width={fretWidth * fretCount} height={bodyHeight - padTop - padBottom + 20}
          fill="#15181d" stroke="none" rx="3"
        />
        {/* casas */}
        {fretLines.map((f) => (
          <line
            key={`f${f}`}
            x1={leftHanded ? width - (nutWidth + fretWidth * f) : nutWidth + fretWidth * f}
            x2={leftHanded ? width - (nutWidth + fretWidth * f) : nutWidth + fretWidth * f}
            y1={padTop - 8} y2={bodyHeight - padBottom + 8}
            stroke={f === 0 ? 'var(--text-3)' : 'rgba(255,255,255,0.10)'} strokeWidth={f === 0 ? 3.5 : 1}
          />
        ))}
        {/* marcadores de casa */}
        {inlays.map((f) => (
          <g key={`i${f}`}>
            {f === 12 || f === 24 ? (
              <>
                <circle cx={xFor(f)} cy={padTop + stringGap * 1.4} r={3} fill="rgba(255,255,255,0.18)" />
                <circle cx={xFor(f)} cy={padTop + stringGap * (strings - 2.4)} r={3} fill="rgba(255,255,255,0.18)" />
              </>
            ) : (
              <circle cx={xFor(f)} cy={padTop + stringGap * ((strings - 1) / 2)} r={3.2} fill="rgba(255,255,255,0.18)" />
            )}
          </g>
        ))}
        {/* cordas: 1 (aguda) no topo */}
        {tuning.map((_, i) => {
          const stringNo = i + 1
          const y = yFor(stringNo)
          const thickness = 0.7 + (strings - stringNo) * 0.22
          return (
            <line
              key={`s${stringNo}`} x1={leftHanded ? 6 : nutWidth} x2={leftHanded ? width - nutWidth : width - 6}
              y1={y} y2={y} stroke="var(--text-3)" strokeWidth={thickness} opacity={0.65}
            />
          )
        })}
        {/* nomes das cordas soltas */}
        {tuning.map((t, i) => (
          <text
            key={`o${i}`} x={leftHanded ? width - 10 : 10} y={yFor(i + 1) + 4}
            fontSize="10" fill="var(--text-3)" textAnchor="middle"
          >
            {t.replace(/\d/, '')}
          </text>
        ))}
        {/* números das casas */}
        {inlays.map((f) => (
          <text key={`n${f}`} x={xFor(f)} y={bodyHeight - 7} fontSize="9.5" fill="var(--text-2)" textAnchor="middle">
            {f}
          </text>
        ))}
        {/* marcas */}
        {marks.map((m, idx) => {
          const x = xFor(m.fret)
          const y = yFor(m.string)
          const color = TONE_COLOR[m.tone ?? 'scale'] ?? TONE_COLOR.scale
          const isRoot = m.tone === 'root'
          return (
            <g
              key={`m${idx}`}
              style={{ cursor: onFretClick ? 'pointer' : 'default' }}
              onClick={() => onFretClick?.({ string: m.string, fret: m.fret })}
              opacity={dim ? 0.6 : 1}
            >
              <circle cx={x} cy={y} r={isRoot ? 11 : 10} fill={color} opacity={isRoot ? 0.95 : 0.75} />
              {m.label && (
                <text x={x} y={y + 3.5} fontSize="9.5" fontWeight="700" textAnchor="middle" fill={isRoot ? '#151006' : '#0b0d0f'}>
                  {m.label}
                </text>
              )}
            </g>
          )
        })}
        {/* nomes das notas por baixo das marcas quando pedido */}
        {showNoteNames && marks.filter((m) => !m.label).map((m, idx) => {
          const midi = openMidis[strings - m.string] + m.fret
          return (
            <text key={`t${idx}`} x={xFor(m.fret)} y={yFor(m.string) - 13} fontSize="8.5" fill="var(--text-2)" textAnchor="middle">
              {pcName(midi)}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

import { Link } from 'react-router-dom'
import { useApi } from '../lib/store'
import { ChordDiagram } from './ChordDiagram'
import type { ChordPosition } from '../lib/types'

type ChordResponse = { chord: { id: string; name: string; difficulty: number; positions: ChordPosition[] } }

/** Acorde com diagrama, carregado a pedido — evita sair da página da música. */
export function ChordChip({ name, size = 104 }: { name: string; size?: number }) {
  const { data } = useApi<ChordResponse>(`/chords/${encodeURIComponent(name)}`)
  const position = data?.chord.positions?.[0]
  return (
    <Link to={`/chords/${encodeURIComponent(name)}`} className="chord-inline" title={`${name} — abrir ficha completa`}>
      {position ? <ChordDiagram position={position} size={size} /> : <div className="cover" style={{ width: size, height: size * 0.92 }} />}
      <span className="label">{name}</span>
    </Link>
  )
}

export function useApiSimple<T>(path: string) {
  return useApi<T>(path)
}

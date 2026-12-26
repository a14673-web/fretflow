/** Gráficos em SVG puro, calculados a partir de dados reais. */

export function BarChart({
  data, height = 150, unit = 'min', color = 'var(--accent)',
}: {
  data: { label: string; value: number; hint?: string }[]
  height?: number
  unit?: string
  color?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const barWidth = 100 / Math.max(data.length, 1)
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height, padding: '0 2px' }}>
        {data.map((d, i) => {
          const h = (d.value / max) * (height - 22)
          return (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
              title={`${d.label}: ${d.value}${unit}${d.hint ? ` — ${d.hint}` : ''}`}>
              <div style={{ height: height - 22, display: 'flex', alignItems: 'flex-end', width: '100%' }}>
                <div style={{
                  width: '100%', height: Math.max(d.value > 0 ? 3 : 1, h),
                  background: d.value > 0 ? color : 'var(--surface-3)',
                  borderRadius: 3, transition: 'height 0.3s',
                }} />
              </div>
              <span style={{ fontSize: 9, color: 'var(--text-3)', whiteSpace: 'nowrap' }}>{d.label}</span>
            </div>
          )
        })}
      </div>
      <div className="row between tiny muted" style={{ marginTop: 6 }}>
        <span>máx. {Math.round(max)}{unit}</span>
        <span>{data.length} {data.length === 1 ? 'registo' : 'registos'}</span>
      </div>
    </div>
  )
}

export function LineChart({
  data, height = 140, color = 'var(--accent-2)',
}: { data: { label: string; value: number }[]; height?: number; color?: string }) {
  if (!data.length) return <div className="muted tiny">Sem dados.</div>
  const max = Math.max(1, ...data.map((d) => d.value))
  const width = 100
  const points = data.map((d, i) => {
    const x = data.length === 1 ? 50 : (i / (data.length - 1)) * width
    const y = height - 18 - (d.value / max) * (height - 30)
    return { x, y, ...d }
  })
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none">
        <path d={`${path} L${width},${height - 18} L0,${height - 18} Z`} fill={color} opacity={0.12} />
        <path d={path} fill="none" stroke={color} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={1.6} fill={color} />
        ))}
      </svg>
      <div className="row between tiny muted">
        <span>{data[0]?.label}</span>
        <span>máx. {Math.round(max)}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  )
}

export function Ring({ value, total, label, size = 92 }: { value: number; total: number; label: string; size?: number }) {
  const pct = total ? value / total : 0
  const radius = size / 2 - 7
  const circumference = 2 * Math.PI * radius
  return (
    <div style={{ display: 'grid', placeItems: 'center', position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--surface-3)" strokeWidth={7} />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--accent)" strokeWidth={7}
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - pct)} strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.4s' }}
        />
      </svg>
      <div style={{ position: 'absolute', textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{Math.round(pct * 100)}%</div>
        <div className="tiny muted">{label}</div>
      </div>
    </div>
  )
}

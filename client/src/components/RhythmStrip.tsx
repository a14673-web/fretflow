import type { RhythmPattern } from '../lib/music'

/**
 * Padrão de batida visual: setas para baixo/cima, acentos, pausas, subdivisões
 * e contagem do compasso. A animação é controlada por `activeStep` (o metrónomo
 * do estúdio é que manda — não há dois relógios a competir).
 */
export function RhythmStrip({
  pattern,
  activeStep = null,
  size = 'md',
  onStepClick,
}: {
  pattern: RhythmPattern
  activeStep?: number | null
  size?: 'sm' | 'md'
  onStepClick?: (step: number) => void
}) {
  const steps = pattern.pattern ?? []
  const subdivision = pattern.subdivision || steps.length || 4
  const perBeat = subdivision / (pattern.beatsPerBar || 4)
  const scale = size === 'sm' ? 0.78 : 1

  return (
    <div className="rhythm-strip" role="img"
      aria-label={`Padrão de batida ${pattern.name}: ${steps.map((s) => s.stroke).join(' ')}`}>
      <div className="rhythm-beats">
        {Array.from({ length: pattern.beatsPerBar || 4 }, (_, b) => (
          <span key={b} className={`rhythm-beat ${activeStep != null && Math.floor(activeStep / perBeat) === b ? 'active' : ''}`}>
            {b + 1}
          </span>
        ))}
      </div>
      <div className="rhythm-steps">
        {steps.map((step) => {
          const isBeat = step.step % perBeat === 0
          const active = activeStep === step.step
          return (
            <button
              key={step.step}
              type="button"
              className={`rhythm-step ${step.stroke === 'D' ? 'down' : step.stroke === 'U' ? 'up' : 'rest'}`
                + `${step.accent ? ' accent' : ''}${isBeat ? ' on-beat' : ' off-beat'}${active ? ' active' : ''}`}
              style={{ width: 26 * scale, height: 40 * scale, fontSize: 13 * scale }}
              onClick={() => onStepClick?.(step.step)}
              aria-label={`Passo ${step.step + 1}: ${step.stroke === 'D' ? 'desce' : step.stroke === 'U' ? 'sobe' : 'pausa'}${step.accent ? ' (acento)' : ''}`}
            >
              <span className="rhythm-arrow">{step.stroke === 'D' ? '↓' : step.stroke === 'U' ? '↑' : '·'}</span>
              {step.accent && <span className="rhythm-accent" aria-hidden="true">›</span>}
            </button>
          )
        })}
      </div>
      <div className="rhythm-legend tiny muted">
        <span>{steps.filter((s) => s.stroke === 'D').length} descidas</span>
        <span>{steps.filter((s) => s.stroke === 'U').length} subidas</span>
        <span>{steps.filter((s) => s.stroke === '-').length} pausas</span>
        <span>{subdivision} subdivisões · {pattern.beatsPerBar}/4</span>
      </div>
    </div>
  )
}

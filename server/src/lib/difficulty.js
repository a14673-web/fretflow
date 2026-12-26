// Dificuldade automática do FretFlow.
//
// Regras:
//  • Nunca inventa: se faltarem dados suficientes, devolve `null` + `label: 'unknown'`.
//  • É determinística: os mesmos dados produzem sempre a mesma classificação.
//  • É independente da avaliação pessoal do utilizador (`songs.difficulty` é outra coisa).
//  • Distingue versões: acústica / simplificada / original (campo `variant`).

const BARRE_CHORDS = new Set(['F', 'Fm', 'Bb', 'Bm', 'B', 'F#', 'F#m', 'C#', 'C#m', 'G#', 'G#m', 'D#', 'Eb', 'Ab'])

const COMPLEX_TECHNIQUES = [
  'tapping', 'trémolo', 'tremolo', 'sweep', 'fingerstyle', 'dedilhado', 'slide',
  'palm mute', 'harmónicos', 'harmonics', 'galope', 'arpejos', 'bends', 'ligados',
]

export const DIFFICULTY_LABELS = {
  1: 'Muito fácil',
  2: 'Fácil',
  3: 'Intermédia',
  4: 'Difícil',
  5: 'Muito difícil',
}

function levelFromScore(score) {
  if (score < 12) return 1
  if (score < 22) return 2
  if (score < 34) return 3
  if (score < 46) return 4
  return 5
}

/**
 * Calcula a dificuldade a partir de dados verificáveis.
 * @param {object} input
 * @param {string[]} [input.chords]      acordes usados
 * @param {string[]} [input.techniques]  técnicas declaradas
 * @param {number}   [input.bpm]         andamento
 * @param {string}   [input.tuning]      afinação (texto)
 * @param {number}   [input.capo]        capotraste
 * @param {boolean}  [input.hasSolo]     contém solo
 * @param {boolean}  [input.hasTab]      contém tablatura/partitura escrita
 * @param {string}   [input.kind]        'song' | 'riff' | 'solo'
 * @param {number}   [input.sections]    número de secções distintas
 * @param {string}   [input.variant]     'original' | 'acoustic' | 'simplified'
 * @returns {{level:number|null, label:string, score:number|null, factors:string[], confidence:string, basis:string[]}}
 */
export function computeDifficulty(input = {}) {
  const chords = (input.chords ?? []).filter(Boolean)
  const techniques = (input.techniques ?? []).map((t) => String(t).toLowerCase())
  const factors = []
  const basis = []
  let score = 0
  let signals = 0

  // 1. Acordes
  if (chords.length) {
    signals += 2
    basis.push('acordes')
    const unique = [...new Set(chords)]
    if (unique.length <= 3) { score += 2; factors.push(`Apenas ${unique.length} acordes diferentes.`) }
    else if (unique.length <= 6) { score += 6; factors.push(`${unique.length} acordes diferentes.`) }
    else if (unique.length <= 10) { score += 11; factors.push(`${unique.length} acordes diferentes exigem várias mudanças.`) }
    else { score += 16; factors.push(`${unique.length} acordes diferentes — vocabulário harmónico extenso.`) }

    const barres = unique.filter((c) => BARRE_CHORDS.has(c.replace(/m(in|aj)?\d*$/i, '') || c))
    if (barres.length) {
      score += Math.min(9, barres.length * 3)
      factors.push(`${barres.length} acorde(s) com pestana (${barres.slice(0, 4).join(', ')}).`)
    }
    const sevenths = unique.filter((c) => /(7|9|11|13|sus|add|dim|aug)/i.test(c))
    if (sevenths.length) {
      score += Math.min(6, sevenths.length * 2)
      factors.push(`${sevenths.length} acorde(s) com extensões ou alterações.`)
    }
  }

  // 2. Técnicas
  if (techniques.length) {
    signals += 2
    basis.push('técnicas')
    const complex = techniques.filter((t) => COMPLEX_TECHNIQUES.some((c) => t.includes(c)))
    if (complex.length) {
      score += Math.min(14, complex.length * 4)
      factors.push(`Técnicas exigentes: ${[...new Set(complex)].slice(0, 4).join(', ')}.`)
    }
    if (techniques.some((t) => /pestana|barre/.test(t))) { score += 4; factors.push('Uso de pestana ao longo da música.') }
  }

  // 3. Andamento
  if (typeof input.bpm === 'number' && input.bpm > 0) {
    signals += 1
    basis.push('andamento')
    if (input.bpm >= 160) { score += 10; factors.push(`Andamento muito rápido (${input.bpm} BPM).`) }
    else if (input.bpm >= 130) { score += 7; factors.push(`Andamento rápido (${input.bpm} BPM).`) }
    else if (input.bpm >= 100) { score += 4; factors.push(`Andamento médio (${input.bpm} BPM).`) }
    else { score += 1; factors.push(`Andamento lento (${input.bpm} BPM).`) }
  }

  // 4. Estrutura
  if (input.kind === 'solo') { score += 6; signals += 1; basis.push('tipo: solo'); factors.push('Peça instrumental de solo.') }
  if (input.kind === 'riff') { score += 2; signals += 1; basis.push('tipo: riff'); factors.push('Excerto instrumental curto (riff).') }
  if (typeof input.sections === 'number' && input.sections > 3) {
    score += Math.min(8, (input.sections - 3) * 2); signals += 1; basis.push('estrutura')
    factors.push(`${input.sections} secções distintas a coordenar.`)
  }
  if (input.hasSolo) { score += 6; signals += 1; basis.push('solo'); factors.push('Inclui solo.') }
  if (input.hasTab) { score += 2; basis.push('tablatura'); factors.push('Existe tablatura/partitura escrita.') }

  // 5. Afinação e capotraste (não tornam difícil por si, mas indicam adaptação)
  if (input.capo && Number(input.capo) > 0) { score += 1; factors.push(`Requer capotraste na casa ${input.capo}.`) }
  if (input.tuning && !/^(E|Mi)\s*(standard|padrão)/i.test(String(input.tuning))) {
    score += 2; factors.push('Afinação não standard.')
  }

  // 6. Variante reduzida
  if (input.variant === 'simplified') { score = Math.round(score * 0.6); factors.push('Versão simplificada — mais acessível do que o original.') }
  if (input.variant === 'acoustic') { factors.push('Versão acústica — a dificuldade pode diferir da gravação original.') }

  // Exigir evidência musical real: acordes ou andamento. Técnicas sozinhas não
  // chegam para classificar uma obra — nesse caso a dificuldade fica "por determinar".
  const hasHarmonic = chords.length >= 3
  const hasTempo = typeof input.bpm === 'number' && input.bpm > 0
  const enough = hasHarmonic || (hasTempo && signals >= 2) || (chords.length >= 1 && signals >= 3)
  if (!enough) {
    return {
      level: null,
      label: 'unknown',
      score: null,
      factors,
      confidence: 'unknown',
      basis,
    }
  }

  const level = levelFromScore(score)
  const confidence = signals >= 4 ? 'high' : signals >= 2 ? 'medium' : 'low'
  return {
    level,
    label: DIFFICULTY_LABELS[level],
    score,
    factors,
    confidence,
    basis,
  }
}

/** Classificação textual usada na interface (nunca inventa um nível quando não há dados). */
export function difficultyBadge(info) {
  if (!info || info.level == null) return { label: 'Por determinar', tone: 'unknown' }
  return { label: info.label, tone: info.level <= 2 ? 'easy' : info.level === 3 ? 'mid' : 'hard' }
}

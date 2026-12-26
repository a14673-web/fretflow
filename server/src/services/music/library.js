// FretFlow :: biblioteca central de acordes e posições.
//
// A biblioteca vive na base de dados (tabelas `chords` e `chord_voicings`) e é
// construída de forma idempotente a partir das fórmulas de `shared/music.mjs`.
// Nada é copiado de fora: cada acorde deriva dos seus intervalos e cada posição
// passa pelo validador de `shared/voicings.mjs` (notas do acorde, extensão,
// número de dedos, fundamental no baixo). Posições que não passam ficam
// marcadas como inválidas e não são recomendadas.

import { adminPool } from '../../db.js'
import {
  CHORD_FORMULAS, CHORD_SUFFIX, SHARP_NAMES, TUNINGS, noteIndex, pcName,
} from '../../../../shared/music.mjs'
import {
  chordAliases, generateVoicings, validateVoicing, voicingDifficulty,
} from '../../../../shared/voicings.mjs'

export const LIBRARY_VERSION = 'fretflow-chords-1'
const ENGINE = 'fretflow-voicing-1'

const QUALITY_CATEGORY = {
  major: 'Tríades', minor: 'Tríades',
  dom7: 'Sétimas', maj7: 'Sétimas', min7: 'Sétimas', minmaj7: 'Sétimas',
  sus2: 'Suspensos', sus4: 'Suspensos',
  dim: 'Aumentados e diminutos', dim7: 'Aumentados e diminutos', aug: 'Aumentados e diminutos', m7b5: 'Aumentados e diminutos',
  six: 'Sextas', min6: 'Sextas',
  nine: 'Extensões', maj9: 'Extensões', min9: 'Extensões', add9: 'Extensões',
  five: 'Power chords',
}

const QUALITY_ORDER = [
  'major', 'minor', 'dom7', 'maj7', 'min7', 'minmaj7', 'six', 'min6',
  'sus2', 'sus4', 'dim', 'dim7', 'aug', 'm7b5', 'five', 'add9', 'nine', 'maj9', 'min9',
]

function intervalsLabel(quality) {
  const formula = CHORD_FORMULAS[quality]
  const names = { 0: '1', 2: '2', 3: 'b3', 4: '3', 5: '4', 6: 'b5', 7: '5', 8: 'b6', 9: '6', 10: 'b7', 11: '7' }
  return formula.intervals.map((i) => names[i] ?? String(i)).join(' – ')
}

/** Cria/mantém os 12 × 19 acordes da biblioteca. */
export async function ensureChordLibrary({ log = () => {} } = {}) {
  let inserted = 0
  let updated = 0
  for (const quality of QUALITY_ORDER) {
    const formula = CHORD_FORMULAS[quality]
    if (!formula) continue
    for (let rootPc = 0; rootPc < 12; rootPc += 1) {
      const root = SHARP_NAMES[rootPc]
      const id = `${root}${CHORD_SUFFIX[quality] ?? ''}`
      const notes = formula.intervals.map((semi) => pcName(rootPc + semi))
      const intervals = intervalsLabel(quality).split(' – ')
      const aliases = chordAliases(rootPc, quality)
      const payload = {
        id,
        name: id,
        root,
        quality,
        category: QUALITY_CATEGORY[quality] ?? 'Extensões',
        family: formula.label,
        notes,
        intervals,
        construction: `${formula.construction}. Intervalos: ${intervalsLabel(quality)}.`,
        aliases,
        formula: { intervals: formula.intervals, essential: formula.essential ?? formula.intervals },
      }
      const { rows } = await adminPool.query(
        `INSERT INTO chords (id, name, root, quality, category, family, difficulty, notes, intervals,
            construction, positions, aliases, formula, catalog_source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'[]'::jsonb,$11,$12::jsonb,'computed')
         ON CONFLICT (id) DO UPDATE SET
           aliases = EXCLUDED.aliases,
           formula = EXCLUDED.formula,
           category = COALESCE(NULLIF(chords.category, ''), EXCLUDED.category),
           family = chords.family
         RETURNING (xmax = 0) AS created`,
        [payload.id, payload.name, payload.root, payload.quality, payload.category, payload.family,
          // dificuldade provisória: é recalculada a partir das posições válidas
          3, notes, intervals, payload.construction, aliases, JSON.stringify(payload.formula)],
      )
      if (rows[0]?.created) inserted += 1
      else updated += 1
    }
  }
  log(`biblioteca de acordes: ${inserted} criados, ${updated} actualizados`)
  return { inserted, updated, qualities: QUALITY_ORDER.length }
}

/** Importa as posições do catálogo histórico (validando-as) para `chord_voicings`. */
async function importCatalogVoicings(log) {
  const { rows: chords } = await adminPool.query('SELECT id, root, quality, positions FROM chords')
  let imported = 0
  let rejected = 0
  for (const chord of chords) {
    const rootPc = noteIndex(chord.root)
    const positions = Array.isArray(chord.positions) ? chord.positions : []
    for (const [index, position] of positions.entries()) {
      const frets = Array.isArray(position?.frets) ? position.frets.map((f) => (f === null ? -1 : Number(f))) : null
      if (!frets || frets.length !== 6) { rejected += 1; continue }
      const check = validateVoicing({ frets }, { rootPc, quality: chord.quality, tuning: 'standard', capo: 0 })
      const fingers = Array.isArray(position.fingers) && position.fingers.length === 6
        ? position.fingers.map((f) => (f === null ? -1 : Number(f)))
        : frets.map((f) => (f > 0 ? 1 : f === 0 ? 0 : -1))
      const openStrings = Array.isArray(position.openStrings)
        ? position.openStrings
        : frets.map((f, i) => (f === 0 ? i + 1 : null)).filter((x) => x != null)
      const mutedStrings = Array.isArray(position.mutedStrings)
        ? position.mutedStrings
        : frets.map((f, i) => (f === -1 ? i + 1 : null)).filter((x) => x != null)
      const notes = check.stats?.notes?.map((n) => n.note) ?? []
      await adminPool.query(
        `INSERT INTO chord_voicings (chord_id, tuning, capo, position, label, frets, fingers, barres,
            base_fret, span, difficulty, open_strings, muted_strings, notes, source, generated_by, valid, validation)
         VALUES ($1::text,'standard',0,$2::int,$3::text,$4::int[],$5::int[],$6::jsonb,$7::int,$8::int,$9::int,
                 $10::int[],$11::int[],$12::text[],'catalog','catalog-1',$13::boolean,$14::jsonb)
         ON CONFLICT (chord_id, tuning, capo, source, frets) DO UPDATE SET
           label = EXCLUDED.label, valid = EXCLUDED.valid, validation = EXCLUDED.validation,
           difficulty = EXCLUDED.difficulty, position = EXCLUDED.position`,
        [chord.id, index, position.label ?? `Posição ${index + 1}`, frets, fingers,
          JSON.stringify(position.barres ?? []), position.baseFret ?? 1,
          check.stats?.span ?? position.span ?? null,
          check.stats ? voicingDifficulty(check.stats) : 3,
          openStrings, mutedStrings, notes, check.ok,
          JSON.stringify({ ok: check.ok, problems: check.problems })],
      )
      imported += 1
    }
  }
  log(`posições do catálogo importadas: ${imported} (${rejected} ignoradas por formato)`)
  return { imported, rejected }
}

/** Calcula posições em falta com o motor de vozes (só as que passam na validação). */
async function computeMissingVoicings(log, { minPositions = 3 } = {}) {
  const { rows } = await adminPool.query(
    `SELECT c.id, c.root, c.quality,
            count(v.id) FILTER (WHERE v.valid AND v.source = 'computed') AS computed,
            count(v.id) FILTER (WHERE v.valid) AS valid
       FROM chords c LEFT JOIN chord_voicings v
         ON v.chord_id = c.id AND v.tuning = 'standard' AND v.capo = 0
      GROUP BY c.id, c.root, c.quality`,
  )
  let added = 0
  let chordsTouched = 0
  for (const chord of rows) {
    if (Number(chord.valid) >= minPositions) continue
    const rootPc = noteIndex(chord.root)
    const needed = minPositions - Number(chord.valid)
    const generated = generateVoicings(rootPc, chord.quality, { limit: Math.max(needed + 2, 4) })
    const valid = generated.filter((v) => v.frets.every((f) => Number.isFinite(f)))
    let placed = 0
    for (const [index, voicing] of valid.entries()) {
      if (placed >= needed) break
      const { rowCount } = await adminPool.query(
        `INSERT INTO chord_voicings (chord_id, tuning, capo, position, label, frets, fingers, barres,
            base_fret, span, difficulty, open_strings, muted_strings, notes, source, generated_by, valid, validation)
         VALUES ($1::text,'standard',0,$2::int,$3::text,$4::int[],$5::int[],$6::jsonb,$7::int,$8::int,$9::int,
                 $10::int[],$11::int[],$12::text[],'computed',$13::text,true,$14::jsonb)
         ON CONFLICT DO NOTHING`,
        [chord.id, 100 + index, voicing.frets.includes(0) ? 'Posição aberta (calculada)' : 'Posição calculada',
          voicing.frets, voicing.fingers, JSON.stringify(voicing.barres), voicing.baseFret,
          voicing.span, voicing.difficulty, voicing.openStrings, voicing.mutedStrings,
          voicing.notes.map((n) => n.note), ENGINE,
          JSON.stringify({ ok: true, problems: [], generated: true })],
      )
      if (rowCount) { added += 1; placed += 1 }
    }
    if (placed) chordsTouched += 1
  }
  log(`posições calculadas: ${added} em ${chordsTouched} acordes`)
  return { added, chords: chordsTouched }
}

/** Recalcula `chords.difficulty` a partir das posições válidas (medida, não palpite). */
async function refreshDifficulty() {
  await adminPool.query(
    `UPDATE chords c
        SET difficulty = LEAST(5, GREATEST(1, sub.min_difficulty))
       FROM (SELECT chord_id, MIN(difficulty) AS min_difficulty
               FROM chord_voicings WHERE valid
              GROUP BY chord_id) sub
      WHERE c.id = sub.chord_id AND c.difficulty IS DISTINCT FROM LEAST(5, GREATEST(1, sub.min_difficulty))`,
  )
}

export async function syncChordLibrary({ log = () => {} } = {}) {
  const library = await ensureChordLibrary({ log })
  const imported = await importCatalogVoicings(log)
  const computed = await computeMissingVoicings(log)
  await refreshDifficulty()
  return { version: LIBRARY_VERSION, engine: ENGINE, ...library, ...imported, ...computed }
}

/** Estado resumido da biblioteca (para a API e para os testes). */
export async function libraryStats() {
  const { rows } = await adminPool.query(
    `SELECT (SELECT count(*) FROM chords)::int AS chords,
            (SELECT count(DISTINCT quality) FROM chords)::int AS qualities,
            (SELECT count(*) FROM chord_voicings)::int AS voicings,
            (SELECT count(*) FROM chord_voicings WHERE valid)::int AS valid_voicings,
            (SELECT count(DISTINCT chord_id) FROM chord_voicings WHERE valid)::int AS chords_with_valid,
            (SELECT count(*) FROM chord_voicings WHERE NOT valid)::int AS invalid_voicings,
            (SELECT count(*) FROM rhythm_patterns)::int AS rhythms`,
  )
  return { ...rows[0], version: LIBRARY_VERSION, engine: ENGINE }
}

// ------------------------------------------------------------------ leitura

function mapVoicing(row) {
  return {
    id: row.id,
    label: row.label,
    tuning: row.tuning,
    capo: row.capo,
    frets: row.frets,
    fingers: row.fingers,
    barres: row.barres ?? [],
    baseFret: row.base_fret,
    span: row.span,
    difficulty: row.difficulty,
    openStrings: row.open_strings ?? [],
    mutedStrings: row.muted_strings ?? [],
    notes: row.notes ?? [],
    source: row.source,
    valid: row.valid,
    validation: row.validation ?? {},
  }
}

/** Acorde + posições (filtradas por afinação/capotraste). */
export async function getChord(symbol, { tuning = 'standard', capo = 0, preferFlats = false } = {}) {
  const rootMatch = /^([A-G][#b]?)/.exec(String(symbol ?? ''))
  const { parseChordSymbol, chordSymbol } = await import('../../../../shared/voicings.mjs')
  const parsed = parseChordSymbol(symbol)
  if (!parsed || parsed.rootPc == null) return null
  const canonical = chordSymbol(parsed.rootPc, parsed.quality, { preferFlats })
  const { rows } = await adminPool.query(
    `SELECT c.*, count(v.id) FILTER (WHERE v.valid) AS valid_positions
       FROM chords c LEFT JOIN chord_voicings v ON v.chord_id = c.id
      WHERE c.root = $1 AND c.quality = $2
      GROUP BY c.id LIMIT 1`,
    [SHARP_NAMES[parsed.rootPc], parsed.quality],
  )
  const chord = rows[0]
  if (!chord) return null
  const { rows: voicings } = await adminPool.query(
    `SELECT * FROM chord_voicings
      WHERE chord_id = $1 AND tuning = $2 AND valid AND (capo = $3 OR $3 = 0)
      ORDER BY source = 'catalog' DESC, difficulty, position`,
    [chord.id, tuning, Number(capo) || 0],
  )
  let list = voicings.map(mapVoicing)
  const seenFrets = new Set()
  list = list.filter((v) => {
    const key = v.frets.join(',')
    if (seenFrets.has(key)) return false
    seenFrets.add(key)
    return true
  })
  // se a afinação/capotraste pedidos não tiverem posições guardadas, gera-se
  if (!list.length) {
    const generated = generateVoicings(parsed.rootPc, parsed.quality, { tuning, capo: Number(capo) || 0, limit: 5 })
    list = generated.map((v, index) => ({
      id: `generated-${index}`, label: v.frets.includes(0) ? 'Posição aberta (calculada)' : 'Posição calculada',
      tuning, capo: Number(capo) || 0, frets: v.frets, fingers: v.fingers, barres: v.barres,
      baseFret: v.baseFret, span: v.span, difficulty: v.difficulty, openStrings: v.openStrings,
      mutedStrings: v.mutedStrings, notes: v.notes.map((n) => n.note),
      source: 'computed', valid: true, validation: { ok: true, problems: [], generated: true },
    }))
  }
  return {
    id: chord.id,
    name: canonical,
    written: parsed.written,
    root: chord.root,
    quality: chord.quality,
    family: chord.family,
    category: chord.category,
    difficulty: chord.difficulty,
    notes: chord.notes,
    intervals: chord.intervals,
    construction: chord.construction,
    aliases: chord.aliases ?? [],
    formula: chord.formula ?? null,
    tuning,
    capo: Number(capo) || 0,
    bassPc: parsed.bassPc,
    positions: list,
    positionCount: list.length,
    libraryVersion: LIBRARY_VERSION,
  }
}

/** Lista de acordes com filtros simples. */
export async function listChords({ search, quality, root, category, limit = 240, offset = 0, tuning = 'standard', capo = 0 } = {}) {
  const params = [String(tuning), Number(capo) || 0]
  const clauses = []
  if (search) {
    params.push(`%${String(search).toLowerCase()}%`)
    clauses.push(`(lower(c.name) LIKE $${params.length} OR lower(c.family) LIKE $${params.length}
      OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(a) LIKE $${params.length}))`)
  }
  if (quality) { params.push(String(quality)); clauses.push(`c.quality = $${params.length}::text`) }
  if (root) { params.push(String(root)); clauses.push(`c.root = $${params.length}::text`) }
  if (category) { params.push(String(category)); clauses.push(`c.category = $${params.length}::text`) }
  const limitParam = params.push(Math.min(400, Math.max(1, Number(limit) || 240)))
  const offsetParam = params.push(Math.max(0, Number(offset) || 0))
  const { rows } = await adminPool.query(
    `SELECT c.*, count(v.id) FILTER (WHERE v.valid) AS valid_positions,
            count(*) OVER () AS total_count,
            (SELECT jsonb_build_object(
                'frets', b.frets, 'fingers', b.fingers, 'barres', b.barres,
                'baseFret', b.base_fret, 'label', b.label, 'difficulty', b.difficulty,
                'source', b.source, 'notes', b.notes, 'openStrings', b.open_strings,
                'mutedStrings', b.muted_strings)
               FROM chord_voicings b
              WHERE b.chord_id = c.id AND b.valid AND b.tuning = $1 AND (b.capo = $2 OR $2 = 0)
              ORDER BY b.source = 'catalog' DESC, b.difficulty, b.position
              LIMIT 1) AS best_position
       FROM chords c
       LEFT JOIN chord_voicings v
         ON v.chord_id = c.id AND v.tuning = $1 AND (v.capo = $2 OR $2 = 0)
      ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
      GROUP BY c.id
      ORDER BY c.difficulty,
               array_position(ARRAY['C','D','E','F','G','A','B']::text[], c.root), c.root, c.quality
      LIMIT $${limitParam} OFFSET $${offsetParam}`,
    params,
  )
  return {
    chords: rows.map((row) => ({
      id: row.id, name: row.name, root: row.root, quality: row.quality, family: row.family,
      category: row.category, difficulty: row.difficulty, notes: row.notes, intervals: row.intervals,
      aliases: row.aliases ?? [], construction: row.construction,
      validPositions: Number(row.valid_positions ?? 0),
      bestPosition: row.best_position ?? null,
    })),
    total: rows[0]?.total_count ? Number(rows[0].total_count) : 0,
  }
}

/** Posições de vários acordes de uma vez (para progressões). */
export async function voicingsForSequence(symbols, { tuning = 'standard', capo = 0, perChord = 3 } = {}) {
  const out = {}
  const unique = [...new Set((symbols ?? []).filter(Boolean))]
  for (const symbol of unique.slice(0, 48)) {
    const chord = await getChord(symbol, { tuning, capo })
    out[symbol] = chord
      ? { name: chord.name, notes: chord.notes, difficulty: chord.difficulty, positions: chord.positions.slice(0, perChord) }
      : { name: symbol, notes: [], difficulty: null, positions: [], unavailable: true }
  }
  return out
}

export { TUNINGS }

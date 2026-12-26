import { adminPool } from './db.js'
import { buildChordCatalog } from './chords/buildCatalog.mjs'

/** Semeia o catálogo de acordes (conteúdo global, validado nota a nota). */
export async function seedChords(log = console.log) {
  const { chords, rejected } = buildChordCatalog()
  const client = await adminPool.connect()
  try {
    await client.query('BEGIN')
    for (const c of chords) {
      await client.query(
        `INSERT INTO chords (id, name, root, quality, category, family, difficulty, notes, intervals, construction, positions)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, root = EXCLUDED.root, quality = EXCLUDED.quality,
           category = EXCLUDED.category, family = EXCLUDED.family, difficulty = EXCLUDED.difficulty,
           notes = EXCLUDED.notes, intervals = EXCLUDED.intervals,
           construction = EXCLUDED.construction, positions = EXCLUDED.positions`,
        [c.id, c.name, c.root, c.quality, c.category, c.family, c.difficulty,
          c.notes, c.intervals, c.construction, JSON.stringify(c.positions)],
      )
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
  const positions = chords.reduce((acc, c) => acc + c.positions.length, 0)
  log(`[seed] ${chords.length} acordes, ${positions} posições verificadas${rejected.length ? `, ${rejected.length} rejeitadas pela validação` : ''}`)
  return { chords: chords.length, positions, rejected }
}

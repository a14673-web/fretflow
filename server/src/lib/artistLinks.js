import { adminPool } from '../db.js'
import { ARTISTS, ARTIST_INDEX, normalizeSearch } from '../content/artists.mjs'

/**
 * Liga artistas já guardados como texto livre (profiles.favorite_artists) às
 * entradas reais do catálogo. Idempotente: corre a cada arranque e só acrescenta
 * o que falta. O que não existir no catálogo fica como registo manual, claramente
 * identificado — nunca é descartado.
 */
export async function linkLegacyArtists() {
  const { rows } = await adminPool.query(
    'SELECT user_id, favorite_artists FROM profiles WHERE favorite_artists IS NOT NULL')
  if (!rows.length) return 0

  const byName = new Map(ARTISTS.map((a) => [normalizeSearch(a.name), a]))
  const byAlias = new Map()
  for (const a of ARTISTS) for (const alias of a.aliases ?? []) byAlias.set(normalizeSearch(alias), a)

  let created = 0
  for (const row of rows) {
    const names = Array.isArray(row.favorite_artists) ? row.favorite_artists : []
    for (const raw of names) {
      const name = String(raw ?? '').trim()
      if (!name) continue
      const key = normalizeSearch(name)
      const match = byName.get(key) ?? byAlias.get(key)
      if (match) {
        const r = await adminPool.query(
          `INSERT INTO artist_links (user_id, slug, display_name, source, weight, origin)
           VALUES ($1,$2,$3,'catalog',3,'onboarding')
           ON CONFLICT DO NOTHING RETURNING id`,
          [row.user_id, match.slug, match.name])
        created += r.rowCount
      } else {
        const r = await adminPool.query(
          `INSERT INTO artist_links (user_id, slug, display_name, source, weight, origin)
           VALUES ($1,NULL,$2,'manual',2,'manual')
           ON CONFLICT DO NOTHING RETURNING id`,
          [row.user_id, name])
        created += r.rowCount
      }
    }
  }
  return created
}

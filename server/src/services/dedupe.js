// Classificação de versões e deduplicação de gravações.
//
// Regra central: dois resultados só são o mesmo registo quando a chave é igual —
// título normalizado + artista + tipo de versão + duração (arredondada a 2 s).
// Resultados diferentes com o mesmo título (uma capa, uma versão ao vivo) ficam SEPARADOS.

import { normalizeText } from '../services/catalog.js'

/** Palavras que identificam o tipo de versão, em português e inglês. */
const VARIANT_MARKERS = [
  { variant: 'live', re: /\b(live|ao vivo|gravado ao vivo|em directo|in concert|unplugged session)\b/i },
  { variant: 'acoustic', re: /\b(acoustic|acustico|acústica|unplugged|acoustic version)\b/i },
  { variant: 'instrumental', re: /\b(instrumental|karaoke|playback)\b/i },
  { variant: 'demo', re: /\b(demo|outtake|alternate take|early version)\b/i },
  { variant: 'remix', re: /\b(remix|rmx|re-mix|extended mix|club mix|dub mix)\b/i },
  { variant: 'cover', re: /\b(cover|tribute|in the style of)\b/i },
  { variant: 'remaster', re: /\b(remaster(ed)?|digital remaster|remasterizado)\b/i },
]

/**
 * Descobre o tipo de versão a partir do título e da indicação da fonte.
 * "Remaster" não é uma versão diferente para efeitos de aprendizagem: é a mesma
 * gravação com outro master. Por isso `variant` fica 'original' e marca-se a nota.
 */
export function classifyVariant(title, { disambiguation = '', secondaryTypes = [] } = {}) {
  const haystack = `${title ?? ''} ${disambiguation ?? ''} ${(secondaryTypes ?? []).join(' ')}`
  const remaster = /\b(remaster(ed)?|digital remaster|remasterizado)\b/i.test(haystack)

  for (const { variant, re } of VARIANT_MARKERS) {
    if (variant === 'remaster') continue
    if (re.test(haystack)) return { variant, remaster, matched: re.source }
  }
  if ((secondaryTypes ?? []).includes('Live')) return { variant: 'live', remaster, matched: 'secondary-type:Live' }
  if ((secondaryTypes ?? []).includes('Compilation')) return { variant: 'original', remaster, matched: 'compilation' }
  return { variant: 'original', remaster, matched: remaster ? 'remaster' : null }
}

/** Duração em segundos arredondada a 2 s (evita duplicados por 1 ms de diferença). */
export function durationBucket(durationMs) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 0
  return Math.round(durationMs / 2000) * 2
}

/**
 * Título sem qualificadores editoriais ("2011 Remaster", "Deluxe Edition", "Mono"…).
 * Só remove o que é ruído de edição: «Ao Vivo», «Acoustic» e afins ficam no
 * título e são tratados pelo tipo de versão, para nunca colapsarem por engano.
 */
const EDITORIAL_NOISE = new RegExp(
  '\\s*[([\\-–]\\s*(?:\\d{4}\\s*)?(?:digital(?:ly)?\\s+)?(?:remaster(?:ed)?|remasterizado|deluxe(?:\\s+edition)?|' +
  'anniversary\\s+edition|bonus\\s+track|album\\s+version|single\\s+version|radio\\s+edit|explicit|clean|mono|stereo|edit)(?:\\s+(?:version|edition|mix|remaster))?(?:\\s+\\d{4})?\\s*[)\\]]?',
  'gi',
)

export function baseTitle(title) {
  return normalizeText(String(title ?? '').replace(EDITORIAL_NOISE, ' '))
}

/**
 * Chave de deduplicação. O tipo de versão faz parte da chave: uma versão ao vivo
 * e a de estúdio do mesmo tema NUNCA colapsam.
 */
export function dedupeKey({ title, artist, variant, durationMs }) {
  const t = baseTitle(title)
  const a = normalizeText(artist ?? '')
  if (!t) return null
  return `${t}|${a}|${variant ?? 'unknown'}|${durationBucket(durationMs)}`
}

/**
 * Junta resultados de várias fontes, mantendo a primeira ocorrência de cada chave.
 * Um resultado sem chave (sem título) é descartado em vez de entrar às cegas.
 */
export function mergeByDedupe(items, { preferProviders = ['musicbrainz'] } = {}) {
  const byKey = new Map()
  for (const item of items) {
    if (!item) continue
    const key = item.dedupeKey ?? dedupeKey(item)
    if (!key) continue
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { ...item, dedupeKey: key, sources: [item.provider ?? 'unknown'] })
      continue
    }
    // Já existe: acumula a proveniência, as edições equivalentes e fica com o
    // melhor (por ordem de preferência). As edições são mostradas como
    // «também disponível em…», para não se perder a informação que o utilizador
    // precisa para distinguir versões.
    existing.sources = Array.from(new Set([...(existing.sources ?? []), item.provider ?? 'unknown']))
    if (item.mbid && item.mbid !== existing.mbid) {
      const editions = existing.editions ?? []
      if (!editions.some((e) => e.mbid === item.mbid)) {
        editions.push({
          mbid: item.mbid,
          title: item.title,
          note: item.variantNote ?? null,
          provider: item.provider ?? null,
        })
      }
      existing.editions = editions
    }
    const better = preferProviders.indexOf(item.provider) !== -1 &&
      preferProviders.indexOf(item.provider) < preferProviders.indexOf(existing.provider ?? '')
    if (better) {
      const sources = existing.sources
      Object.assign(existing, { ...item, dedupeKey: key, sources })
    }
  }
  return Array.from(byKey.values())
}

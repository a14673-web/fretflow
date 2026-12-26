// Cliente mínimo da API Web da MusicBrainz (https://musicbrainz.org/doc/MusicBrainz_API).
//
// Regras respeitadas por construção:
//  · User-Agent identificativo com versão e contacto (obrigatório, senão é bloqueado);
//  · um pedido de cada vez, com intervalo mínimo (ver lib/rateLimit.js);
//  · 503/429 tratados como "abranda": activa cooldown e devolve erro tratável;
//  · resultados guardados em cache na base de dados, para não repetir pedidos.

import { adminPool } from '../db.js'
import { musicbrainzQueue, SourceBusyError } from '../lib/rateLimit.js'

const BASE = () => process.env.FF_MB_BASE || 'https://musicbrainz.org/ws/2'
const UA = () =>
  process.env.FF_MB_USER_AGENT ||
  'FretFlow/2.0 (+https://fretflow-uzih.onrender.com)'
const TIMEOUT_MS = Number(process.env.FF_MB_TIMEOUT_MS ?? 8000)

/** Registo do pedido, para diagnóstico de quota. Nunca falha o pedido por causa disto. */
async function logRequest(url, { status, latencyMs, error } = {}) {
  try {
    await adminPool.query(
      'INSERT INTO source_requests (source_id, url, status, latency_ms, error) VALUES ($1, $2, $3, $4, $5)',
      ['musicbrainz', url.slice(0, 500), status ?? null, latencyMs ?? null, error ? String(error).slice(0, 300) : null],
    )
  } catch { /* o diagnóstico nunca bloqueia a funcionalidade */ }
}

function buildUrl(entity, params) {
  const url = new URL(`${BASE()}/${entity}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  url.searchParams.set('fmt', 'json')
  return url.toString()
}

/**
 * Pedido JSON à MusicBrainz, serializado pela fila global.
 * Lança SourceBusyError quando a fonte pede para abrandar.
 */
export async function mbRequest(entity, params = {}) {
  const url = buildUrl(entity, params)
  return musicbrainzQueue.run(async () => {
    const started = Date.now()
    let res
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': UA(), Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (err) {
      const latency = Date.now() - started
      musicbrainzQueue.note(0)
      await logRequest(url, { status: 0, latencyMs: latency, error: err.message })
      throw new SourceBusyError('Não foi possível contactar a MusicBrainz agora.', 0)
    }
    const latency = Date.now() - started
    musicbrainzQueue.note(res.status)
    if (res.status === 503 || res.status === 429) {
      musicbrainzQueue.trip('MusicBrainz devolveu 503/429 (limite de pedidos).', res.status)
      await logRequest(url, { status: res.status, latencyMs: latency, error: 'rate limited' })
      throw new SourceBusyError(
        'A MusicBrainz está a limitar pedidos. Tenta novamente dentro de um minuto.',
        musicbrainzQueue.state().cooldownUntil ? 60_000 : 0,
      )
    }
    if (!res.ok) {
      await logRequest(url, { status: res.status, latencyMs: latency, error: `HTTP ${res.status}` })
      throw new SourceBusyError(`A MusicBrainz respondeu ${res.status}.`, 0)
    }
    const body = await res.json().catch(() => null)
    await logRequest(url, { status: res.status, latencyMs: latency })
    if (!body) throw new SourceBusyError('Resposta inválida da MusicBrainz.', 0)
    return body
  })
}

export function mbStatus() {
  return { source: 'musicbrainz', base: BASE(), userAgent: UA(), ...musicbrainzQueue.state() }
}

export { SourceBusyError }

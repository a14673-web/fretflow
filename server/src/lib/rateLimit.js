// Fila e limitador por fonte externa.
//
// A MusicBrainz aceita, em média, 1 pedido por segundo por IP e responde 503 a
// *todos* os pedidos quando o limite é excedido. Por isso os pedidos deste processo
// passam todos por uma fila única: nunca há dois pedidos em paralelo e há sempre
// um intervalo mínimo entre eles.

const DEFAULT_MIN_INTERVAL_MS = Number(process.env.FF_MB_MIN_INTERVAL_MS ?? 1100)
const DEFAULT_COOLDOWN_MS = Number(process.env.FF_MB_COOLDOWN_MS ?? 60_000)

export class SourceBusyError extends Error {
  constructor(message, retryAfterMs = 0) {
    super(message)
    this.name = 'SourceBusyError'
    this.status = 503
    this.retryAfterMs = retryAfterMs
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function createSourceQueue({
  name = 'fonte',
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  cooldownMs = DEFAULT_COOLDOWN_MS,
} = {}) {
  let tail = Promise.resolve()
  let lastStartedAt = 0
  let cooldownUntil = 0
  const stats = { calls: 0, failures: 0, busy: 0, lastError: null, lastStatus: null, lastAt: null }

  /** Reserva a vez na fila, espera o intervalo mínimo e corre a tarefa. */
  async function run(task) {
    const previous = tail
    let release
    tail = new Promise((resolve) => { release = resolve })
    await previous
    try {
      const now = Date.now()
      if (now < cooldownUntil) {
        stats.busy += 1
        throw new SourceBusyError(
          `${name} pediu para abrandar. Tenta daqui a ${Math.ceil((cooldownUntil - now) / 1000)} s.`,
          cooldownUntil - now,
        )
      }
      const wait = lastStartedAt + minIntervalMs - now
      if (wait > 0) await sleep(wait)
      lastStartedAt = Date.now()
      stats.calls += 1
      stats.lastAt = new Date().toISOString()
      return await task()
    } finally {
      release()
    }
  }

  /** Activa um período de silêncio (após 503/429) e registra o erro. */
  function trip(reason, status = 503) {
    cooldownUntil = Date.now() + cooldownMs
    stats.failures += 1
    stats.lastError = reason
    stats.lastStatus = status
  }

  function note(status) {
    stats.lastStatus = status
  }

  function state() {
    return {
      name,
      minIntervalMs,
      cooldownUntil: cooldownUntil > Date.now() ? new Date(cooldownUntil).toISOString() : null,
      ...stats,
    }
  }

  return { run, trip, note, state }
}

// Uma fila por fonte. A MusicBrainz é a única com limite rígido por agora.
export const musicbrainzQueue = createSourceQueue({ name: 'MusicBrainz' })

export const queues = { musicbrainz: musicbrainzQueue }

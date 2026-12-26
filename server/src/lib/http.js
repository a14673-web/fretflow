export class ApiError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export const bad = (msg, details) => new ApiError(400, msg, details)
export const notFound = (msg = 'Não encontrado.') => new ApiError(404, msg)

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function uuid(value, field = 'id') {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw bad(`${field} inválido.`)
  return value
}

export function str(value, field, { max = 500, required = false, trim = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${field} é obrigatório.`)
    return null
  }
  if (typeof value !== 'string') throw bad(`${field} tem de ser texto.`)
  const out = trim ? value.trim() : value
  if (required && !out) throw bad(`${field} é obrigatório.`)
  if (out.length > max) throw bad(`${field} excede ${max} caracteres.`)
  return out === '' ? null : out
}

export function int(value, field, { min = -Infinity, max = Infinity, fallback = null } = {}) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw bad(`${field} tem de ser um número inteiro.`)
  if (n < min || n > max) throw bad(`${field} tem de estar entre ${min} e ${max}.`)
  return n
}

export function bool(value, fallback = false) {
  if (value === undefined || value === null) return fallback
  if (typeof value === 'boolean') return value
  if (value === 'true' || value === 1 || value === '1') return true
  if (value === 'false' || value === 0 || value === '0') return false
  return fallback
}

export function strArray(value, field, { maxItems = 60, maxLen = 80 } = {}) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw bad(`${field} tem de ser uma lista.`)
  if (value.length > maxItems) throw bad(`${field} tem demasiados itens.`)
  return value
    .map((v) => (typeof v === 'string' ? v.trim() : String(v)))
    .filter(Boolean)
    .map((v) => v.slice(0, maxLen))
}

export function enumValue(value, allowed, field, fallback) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback
    throw bad(`${field} é obrigatório.`)
  }
  if (!allowed.includes(value)) throw bad(`${field} tem de ser um de: ${allowed.join(', ')}.`)
  return value
}

export function dateOnly(value, field) {
  if (value === undefined || value === null || value === '') return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) throw bad(`${field} tem uma data inválida.`)
  return d.toISOString().slice(0, 10)
}

export function isoDate(value, field) {
  if (value === undefined || value === null || value === '') return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) throw bad(`${field} tem uma data inválida.`)
  return d.toISOString()
}

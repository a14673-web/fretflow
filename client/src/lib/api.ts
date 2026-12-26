// Cliente HTTP: sessão por cookie httpOnly + token CSRF no cabeçalho das escritas.

let csrfToken: string | null = null

export class ApiError extends Error {
  status: number
  offline: boolean
  constructor(message: string, status = 0, offline = false) {
    super(message)
    this.status = status
    this.offline = offline
  }
}

export function setCsrf(token: string | null) {
  csrfToken = token
}

export function getCsrf() {
  return csrfToken
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken

  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError('Sem ligação ao servidor. A alteração NÃO foi guardada.', 0, true)
  }

  if (response.status === 204) return {} as T

  const text = await response.text()
  let payload: any = null
  try { payload = text ? JSON.parse(text) : null } catch { payload = null }

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth')) {
      window.dispatchEvent(new CustomEvent('ff:unauthorized'))
    }
    throw new ApiError(payload?.error ?? `Erro ${response.status}`, response.status)
  }
  return payload as T
}

export const get = <T>(path: string, signal?: AbortSignal) => api<T>(path, { signal })
export const post = <T>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body })
export const put = <T>(path: string, body?: unknown) => api<T>(path, { method: 'PUT', body })
export const patch = <T>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body })
export const del = <T>(path: string) => api<T>(path, { method: 'DELETE' })

/** Descarrega um ficheiro gerado pelo servidor mantendo a sessão. */
export async function download(path: string, suggestedName: string) {
  const response = await fetch(`/api${path}`, { credentials: 'same-origin' })
  if (!response.ok) {
    let msg = `Erro ${response.status}`
    try { msg = (await response.json()).error ?? msg } catch { /* ignore */ }
    throw new ApiError(msg, response.status)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = suggestedName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

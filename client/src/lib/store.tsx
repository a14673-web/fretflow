import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { get, post, setCsrf, ApiError } from './api'
import type { Instrument, Profile, Settings, User } from './types'

type Toast = { id: number; message: string; tone: 'info' | 'error' | 'success' }

interface AppState {
  ready: boolean
  offlineShell: boolean
  retry: () => Promise<void>
  needsSetup: boolean
  user: User | null
  profile: Profile | null
  instruments: Instrument[]
  settings: Settings | null
  defaultInstrument: Instrument | null
  online: boolean
  login: (email: string, password: string) => Promise<void>
  setup: (email: string, password: string, displayName: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  setProfile: (p: Profile) => void
  setSettings: (s: Settings) => void
  setInstruments: (i: Instrument[]) => void
  toast: (message: string, tone?: Toast['tone']) => void
}

const Ctx = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)
  const [offlineShell, setOfflineShell] = useState(false)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [instruments, setInstruments] = useState<Instrument[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(1)

  const toast = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = toastId.current++
    setToasts((prev) => [...prev, { id, message, tone }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), tone === 'error' ? 7000 : 3600)
  }, [])

  const loadData = useCallback(async () => {
    const data = await get<{ profile: Profile | null; instruments: Instrument[]; settings: Settings | null }>('/profile')
    setProfile(data.profile)
    setInstruments(data.instruments)
    setSettings(data.settings)
  }, [])

  const bootstrap = useCallback(async () => {
    try {
      const status = await get<{ needsSetup: boolean; authenticated: boolean; user: User | null }>('/auth/status')
      setNeedsSetup(status.needsSetup)
      if (status.authenticated) {
        const session = await get<{ user: User; csrf: string }>('/auth/session')
        setCsrf(session.csrf)
        setUser(session.user)
        await loadData()
      } else {
        setUser(null)
        setCsrf(null)
      }
      setOfflineShell(false)
    } catch (err) {
      console.error(err)
      setOfflineShell(true)
    } finally {
      setReady(true)
    }
  }, [loadData, toast])

  useEffect(() => { void bootstrap() }, [bootstrap])

  useEffect(() => {
    const onOnline = () => { setOnline(true); toast('Ligação restabelecida.', 'success') }
    const onOffline = () => { setOnline(false); toast('Sem ligação. As alterações não serão guardadas até voltares a estar online.', 'error') }
    const onUnauthorized = () => { setUser(null); setCsrf(null); toast('Sessão terminada. Inicia sessão novamente.', 'error') }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('ff:unauthorized', onUnauthorized)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('ff:unauthorized', onUnauthorized)
    }
  }, [toast])

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.theme ?? 'midnight'
    document.documentElement.dataset.accent = settings?.accent ?? 'amber'
  }, [settings?.theme, settings?.accent])

  const login = useCallback(async (email: string, password: string) => {
    const res = await post<{ user: User; csrf: string }>('/auth/login', { email, password })
    setCsrf(res.csrf)
    setUser(res.user)
    await loadData()
  }, [loadData])

  const setup = useCallback(async (email: string, password: string, displayName: string) => {
    const res = await post<{ user: User; csrf: string }>('/auth/setup', { email, password, displayName })
    setCsrf(res.csrf)
    setUser(res.user)
    setNeedsSetup(false)
    await loadData()
  }, [loadData])

  const logout = useCallback(async () => {
    try { await post('/auth/logout') } catch { /* sessão pode já ter expirado */ }
    setCsrf(null)
    setUser(null)
    setProfile(null)
    setInstruments([])
    setSettings(null)
  }, [])

  const value = useMemo<AppState>(() => ({
    ready, offlineShell, retry: async () => { setReady(false); await bootstrap() },
    needsSetup, user, profile, instruments, settings,
    defaultInstrument: instruments.find((i) => i.is_default) ?? instruments[0] ?? null,
    online, login, setup, logout,
    refresh: async () => { await loadData() },
    setProfile, setSettings, setInstruments,
    toast,
  }), [ready, offlineShell, bootstrap, needsSetup, user, profile, instruments, settings, online, login, setup, logout, loadData, toast])

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>{t.message}</div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useApp(): AppState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useApp fora do AppProvider')
  return ctx
}

/** Erro legível a partir de qualquer excepção (inclui falha de rede). */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return 'Erro inesperado.'
}

/** Hook de leitura simples com estado de carregamento e recarregamento manual. */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(Boolean(path))
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!path) { setData(null); setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    get<T>(path, controller.signal)
      .then((res) => { setData(res); setLoading(false) })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return
        setError(errorMessage(err))
        setLoading(false)
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, nonce, ...deps])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { data, loading, error, reload, setData }
}

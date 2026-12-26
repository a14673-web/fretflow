import { useState } from 'react'
import { useApp, errorMessage } from '../lib/store'
import { Field } from '../components/ui'
import { Icon } from '../components/Icons'

export function AuthPage({ mode }: { mode: 'setup' | 'login' }) {
  const { setup, login } = useApp()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const isSetup = mode === 'setup'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (isSetup) {
      if (password !== confirm) { setError('As palavras-passe não coincidem.'); return }
      if (password.length < 10) { setError('A palavra-passe tem de ter pelo menos 10 caracteres.'); return }
    }
    setBusy(true)
    try {
      if (isSetup) await setup(email.trim(), password, displayName.trim() || email.split('@')[0])
      else await login(email.trim(), password)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="brand" style={{ marginBottom: 18 }}>
          <div className="brand-mark">FF</div>
          <div>
            <div className="brand-name">FretFlow</div>
            <div className="brand-sub">Plataforma pessoal de guitarra</div>
          </div>
        </div>

        <div className="card" style={{ padding: 22 }}>
          <h1 style={{ fontSize: '1.35rem', marginBottom: 4 }}>
            {isSetup ? 'Criar a conta do proprietário' : 'Entrar'}
          </h1>
          <p className="muted" style={{ fontSize: '0.88rem', marginBottom: 18 }}>
            {isSetup
              ? 'Este FretFlow é privado: só existe uma conta. Cria-a agora — não haverá registo público.'
              : 'Introduz as tuas credenciais para aceder à tua biblioteca e ao teu progresso.'}
          </p>

          <form onSubmit={submit}>
            {isSetup && (
              <Field label="Nome" htmlFor="name" hint="Como queres ser tratado na aplicação.">
                <input id="name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="O teu nome" autoComplete="name" />
              </Field>
            )}
            <Field label="Email" htmlFor="email">
              <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@exemplo.com" autoComplete="username" required />
            </Field>
            <Field label="Palavra-passe" htmlFor="pw"
              hint={isSetup ? 'Mínimo 10 caracteres, com letras e números.' : undefined}>
              <input id="pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSetup ? 'new-password' : 'current-password'} required />
            </Field>
            {isSetup && (
              <Field label="Confirmar palavra-passe" htmlFor="pw2">
                <input id="pw2" className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password" required />
              </Field>
            )}

            {error && (
              <div className="chip bad" style={{ width: '100%', marginBottom: 12, justifyContent: 'flex-start' }}>
                <Icon name="warning" size={14} /> {error}
              </div>
            )}

            <button className="btn primary block" type="submit" disabled={busy}>
              {busy ? 'A processar…' : isSetup ? 'Criar conta e entrar' : 'Entrar'}
            </button>
          </form>

          <div className="divider" />
          <p className="auth-note">
            <Icon name="info" size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            Sessão protegida por cookie httpOnly e token CSRF. A palavra-passe é guardada apenas como hash bcrypt.
            Os dados ficam na base de dados PostgreSQL deste servidor.
          </p>
        </div>
      </div>
    </div>
  )
}

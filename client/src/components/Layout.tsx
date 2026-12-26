import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../lib/store'
import { Icon, type IconName } from './Icons'

type NavEntry = { to: string; label: string; icon: IconName; end?: boolean }

const PRIMARY: NavEntry[] = [
  { to: '/', label: 'Início', icon: 'home', end: true },
  { to: '/search', label: 'Pesquisar', icon: 'search' },
  { to: '/explore', label: 'Explorar', icon: 'compass' },
  { to: '/music', label: 'A Minha Música', icon: 'library' },
  { to: '/progress', label: 'Progresso', icon: 'chart' },
]

const DISCOVER: NavEntry[] = [
  { to: '/songs-catalog', label: 'Músicas completas', icon: 'music' },
  { to: '/riffs', label: 'Riffs', icon: 'bolt' },
  { to: '/solos', label: 'Solos', icon: 'sparkles' },
  { to: '/rhythms', label: 'Ritmos', icon: 'wave' },
  { to: '/collections', label: 'Coleções', icon: 'layers' },
]

const PRACTICE: NavEntry[] = [
  { to: '/chords', label: 'Acordes', icon: 'grid' },
  { to: '/learn', label: 'Aprender', icon: 'book' },
  { to: '/improvise', label: 'Improvisar', icon: 'sparkles' },
  { to: '/tools', label: 'Ferramentas', icon: 'tools' },
  { to: '/analysis', label: 'Analisar áudio', icon: 'wave' },
  { to: '/progressions', label: 'Progressões', icon: 'layers' },
  { to: '/tabs', label: 'Tablaturas', icon: 'list' },
]

const MOBILE: NavEntry[] = [
  { to: '/', label: 'Início', icon: 'home', end: true },
  { to: '/search', label: 'Pesquisar', icon: 'search' },
  { to: '/library', label: 'Acordes', icon: 'grid' },
  { to: '/progressions', label: 'Progressões', icon: 'layers' },
  { to: '/tabs', label: 'Tablaturas', icon: 'list' },
  { to: '/analysis', label: 'Analisar', icon: 'wave' },
  { to: '/settings', label: 'Definições', icon: 'settings' },
]

export function Layout() {
  const { user, profile, online, logout } = useApp()
  const location = useLocation()

  const navItem = (entry: NavEntry) => (
    <NavLink
      key={entry.to}
      to={entry.to}
      end={entry.end}
      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
    >
      <span className="nav-icon"><Icon name={entry.icon} size={18} /></span>
      {entry.label}
    </NavLink>
  )

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">FF</div>
          <div>
            <div className="brand-name">FretFlow</div>
            <div className="brand-sub">Guitarra</div>
          </div>
        </div>

        <nav className="nav">
          {PRIMARY.map(navItem)}
          <div className="nav-group-label">Aprender</div>
          {DISCOVER.map(navItem)}
          <div className="nav-group-label">Prática</div>
          {PRACTICE.map(navItem)}
          <div className="nav-group-label">Conta</div>
          {navItem({ to: '/settings', label: 'Definições', icon: 'settings' })}
        </nav>

        <div className="sidebar-footer">
          {!online && (
            <div className="chip bad" style={{ marginBottom: 8, width: '100%', justifyContent: 'center' }}>
              <Icon name="warning" size={13} /> Sem ligação
            </div>
          )}
          <div className="row" style={{ padding: '4px 8px', justifyContent: 'space-between' }}>
            <div style={{ minWidth: 0 }}>
              <div className="tiny" style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.displayName || user?.email}
              </div>
              <div className="tiny muted">{profile ? `Nível: ${profile.level}` : ''}</div>
            </div>
            <button className="btn ghost icon" title="Terminar sessão" onClick={() => void logout()}>
              <Icon name="logout" size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <div className="content" key={location.pathname}>
          <Outlet />
        </div>
      </div>

      <nav className="mobile-nav" aria-label="Navegação principal">
        <div className="mobile-nav-inner">
          {MOBILE.map((entry) => (
            <NavLink
              key={entry.to}
              to={entry.to}
              end={entry.end}
              className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon name={entry.icon} size={21} />
              {entry.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

import { Suspense, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BookOpenText,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Network,
  Router,
  ServerCog,
  X,
} from 'lucide-react'
import { useDashboard } from '../../app/DashboardContext'
import { StateMessage } from '../ui/StateMessage'
import { StatusPill } from '../ui/StatusPill'
import { ThemeToggle, type Theme } from './ThemeToggle'

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/lab-control', label: 'Lab Control', icon: ServerCog },
  { to: '/topology', label: 'Topology', icon: Network },
  { to: '/experiments', label: 'Experiments', icon: FlaskConical },
  { to: '/implementation-guide', label: 'Implementation Guide', icon: BookOpenText },
]

const TITLES: Record<string, string> = {
  '/': 'Overview',
  '/lab-control': 'Lab Control',
  '/topology': 'Topology',
  '/experiments': 'Experiments',
  '/implementation-guide': 'Implementation Guide',
}

function initialTheme(): Theme {
  const stored = window.localStorage.getItem('lab-theme')
  if (stored === 'dark' || stored === 'light') return stored
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function AppShell() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const dashboard = useDashboard()
  const title = TITLES[location.pathname] || 'Overview'

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    window.localStorage.setItem('lab-theme', next)
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <aside className={`sidebar${mobileOpen ? ' sidebar--open' : ''}`}>
        <div className="brand">
          <img src="/assets/logo.webp" alt="" className="brand__logo" />
          <div className="brand__copy">
            <strong>Network Lab</strong>
            <span>BGP · RPKI · NAT64</span>
          </div>
          <button className="icon-button sidebar__close" type="button" onClick={() => setMobileOpen(false)} aria-label="Tutup navigasi">
            <X size={18} />
          </button>
        </div>
        <nav className="primary-nav" aria-label="Navigasi utama">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__footer">
          <div className="sidebar__lab-label"><Router size={16} aria-hidden="true" /><span>Simulasi lokal</span></div>
          <StatusPill value={dashboard.status.value?.state || 'unavailable'} />
          <span className="sidebar__hint">Containerlab · 10 node</span>
        </div>
      </aside>

      {mobileOpen && <button className="sidebar-scrim" type="button" aria-label="Tutup navigasi" onClick={() => setMobileOpen(false)} />}
      <div className="app-main">
        <header className="topbar">
          <button className="icon-button mobile-menu" type="button" onClick={() => setMobileOpen(true)} aria-label="Buka navigasi">
            <Menu size={19} />
          </button>
          <div className="topbar__breadcrumb">
            <span>Lab workspace</span><span aria-hidden="true">/</span><strong>{title}</strong>
          </div>
          <div className="topbar__actions">
            <span className={`connection-indicator${dashboard.backendConnected ? ' connection-indicator--connected' : ''}`}>
              <span aria-hidden="true" />
              {dashboard.backendConnected ? 'API lokal terhubung' : 'API tidak terhubung'}
            </span>
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
          </div>
        </header>
        <main className="page-content" id="main-content">
          {dashboard.actionError && (
            <div className="global-error">
              <StateMessage kind="error" title="Operasi tidak dapat dimulai" detail={dashboard.actionError} compact />
              <button type="button" className="text-button" onClick={dashboard.dismissActionError}>Tutup</button>
            </div>
          )}
          {!dashboard.backendConnected && (
            <div className="backend-banner">
              <StateMessage
                kind="unavailable"
                compact
                title="Backend lokal tidak terhubung"
                detail="Data runtime dan aksi lab tidak tersedia. Jalankan API di 127.0.0.1:8000 pada host Linux/WSL2 lab."
              />
            </div>
          )}
          <Suspense fallback={<StateMessage kind="loading" title="Memuat halaman" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

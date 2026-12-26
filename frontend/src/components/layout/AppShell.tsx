import { Suspense, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import {
  BookOpenText,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  ServerCog,
  X,
} from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
import { StateMessage } from '../ui/StateMessage'
import { ThemeToggle, type Theme } from './ThemeToggle'

const NAV_ITEMS = [
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/lab-control', label: 'Lab Control', icon: ServerCog },
  { to: '/app/lab-experiments', label: 'Lab Experiments', icon: Network },
  { to: '/app/implementation-guide', label: 'Implementation Guide', icon: BookOpenText },
]

function initialTheme(): Theme {
  const stored = window.localStorage.getItem('lab-theme')
  if (stored === 'dark' || stored === 'light') return stored
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function AppShell() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const dashboard = useDashboard()

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    window.localStorage.setItem('lab-theme', next)
  }

  function toggleNavigation() {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 680px)').matches) {
      setMobileOpen((open) => !open)
    } else {
      setCollapsed((isCollapsed) => !isCollapsed)
    }
  }

  return (
    <div className="app-shell" data-theme={theme} data-sidebar-collapsed={collapsed}>
      <aside className={`sidebar${mobileOpen ? ' sidebar--open' : ''}`}>
        <div className="brand">
          <img src="/assets/logo.webp" alt="" className="brand__logo" />
          <div className="brand__copy">
            <strong>BGP64 Lab</strong>
            <span>BGP hijacking, RPKI ROV, DNS64, and NAT64.</span>
          </div>
          <button className="icon-button sidebar__close" type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <nav className="primary-nav" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}
              aria-label={label}
              title={label}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <Link className="nav-link sidebar__exit" to="/" aria-label="Back to homepage" title="Back to homepage">
          <LogOut size={20} aria-hidden="true" />
          <span>Back to homepage</span>
        </Link>
      </aside>

      {mobileOpen && <button className="sidebar-scrim" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <div className="app-main">
        <header className="topbar">
          <button className="icon-button sidebar-toggle" type="button" onClick={toggleNavigation} aria-label="Toggle navigation" aria-expanded={mobileOpen || !collapsed}>
            <Menu size={18} />
          </button>
          <div className="topbar__actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
          </div>
        </header>
        <main className="page-content" id="main-content">
          {dashboard.actionError && (
            <div className="global-error">
              <StateMessage kind="error" title="Operation could not start" detail={dashboard.actionError} compact />
              <button type="button" className="text-button" onClick={dashboard.dismissActionError}>Dismiss</button>
            </div>
          )}
          <Suspense fallback={<StateMessage kind="loading" title="Loading page" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { isTypingTarget } from '../pages/Home'
import ShortcutsDialog from './ShortcutsDialog'
import ThemeToggle from './ThemeToggle'

const links = [
  { to: '/', label: 'Tools', end: true },
  { to: '/privacy', label: 'Privacy', end: false },
]

export default function Layout() {
  const { pathname } = useLocation()
  // The menu is open only for the route it was opened on, so navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const open = openAt === pathname
  const setOpen = useCallback((o: boolean) => setOpenAt(o ? pathname : null), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])
  const navigate = useNavigate()
  const [help, setHelp] = useState(false)
  useEffect(() => {
    let g = 0 // time of the last "g" key press
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setHelp(false)
      if (isTypingTarget(e)) return
      if (e.key === '?') {
        e.preventDefault()
        setHelp(true)
      } else if (e.key === 'g') g = Date.now()
      else if (e.key === 'h' && Date.now() - g < 1500) {
        g = 0
        navigate('/')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-semibold">
            OpenTools
          </Link>
          <button
            type="button"
            className="min-h-11 rounded border border-slate-400 px-3 py-1 text-sm sm:hidden"
            aria-expanded={open}
            aria-controls="primary-nav"
            onClick={() => setOpen(!open)}
          >
            Menu
          </button>
          <nav
            id="primary-nav"
            aria-label="Primary"
            className={`${open ? 'block' : 'hidden'} absolute left-0 right-0 top-16 z-10 border-b border-slate-300 bg-white p-4 sm:static sm:block sm:border-0 sm:p-0`}
          >
            <ul className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      `inline-block py-2 ${isActive ? 'font-semibold underline' : 'hover:underline'}`
                    }
                  >
                    {l.label}
                  </NavLink>
                </li>
              ))}
              <li>
                <ThemeToggle />
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-5xl px-4 py-6 text-sm text-slate-600">
        <p>Open source (MIT). Hosting has real costs; core features need no account or API key.</p>
        <p className="mt-1 flex flex-wrap gap-x-4">
          <Link to="/privacy" className="inline-block min-h-11 py-2 underline">
            Privacy
          </Link>
          <Link to="/about" className="inline-block min-h-11 py-2 underline">
            About and licences
          </Link>
          <button type="button" className="min-h-11 underline" onClick={() => setHelp(true)}>
            Keyboard shortcuts
          </button>
        </p>
      </footer>
      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
    </div>
  )
}

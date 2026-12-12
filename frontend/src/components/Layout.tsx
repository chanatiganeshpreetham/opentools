import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { isTypingTarget } from '../pages/Home'
import { LogoMark } from './Icons'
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
  // After a route change, start at the top and move focus to <main> so keyboard and screen-reader users
  // land on the new page instead of on the link they used. The first render is left alone.
  const mainRef = useRef<HTMLElement>(null)
  const firstPath = useRef(pathname)
  useEffect(() => {
    if (firstPath.current === pathname) return
    firstPath.current = pathname
    window.scrollTo(0, 0)
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])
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
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:border focus:border-slate-500 focus:bg-white focus:px-4 focus:py-2 focus:font-medium"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="inline-flex min-h-11 items-center gap-2 text-lg font-semibold">
            <LogoMark />
            OpenTools
          </Link>
          <button
            type="button"
            className="min-h-11 rounded-md border border-slate-400 px-4 py-1 text-sm font-medium sm:hidden"
            aria-expanded={open}
            aria-controls="primary-nav"
            onClick={() => setOpen(!open)}
          >
            Menu
          </button>
          <nav
            id="primary-nav"
            aria-label="Primary"
            className={`${open ? 'block' : 'hidden'} absolute left-0 right-0 top-full z-10 border-b border-slate-300 bg-white p-4 shadow-md sm:static sm:shadow-none sm:block sm:border-0 sm:p-0`}
          >
            <ul className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      `inline-block min-h-11 py-2.5 ${isActive ? 'font-semibold underline underline-offset-4' : 'hover:underline underline-offset-4'}`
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
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 focus:outline-none"
      >
        <Outlet />
      </main>
      <footer className="mt-8 border-t border-slate-300 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-6 text-sm text-slate-600">
          <p>
            Open source (MIT). Hosting has real costs; core features need no account or API key.
          </p>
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
        </div>
      </footer>
      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
    </div>
  )
}

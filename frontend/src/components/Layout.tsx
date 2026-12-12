import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useDropGuard } from '../lib/useDropGuard'
import { isTypingTarget } from '../pages/Home'
import { LogoMark } from './Icons'
import ShortcutsDialog from './ShortcutsDialog'
import ThemeToggle from './ThemeToggle'

/** Header links. `cat` links open Home filtered to one category; "Tools" is the full catalogue. */
const links = [
  { to: '/', label: 'Tools', cat: null },
  { to: '/?cat=pdf', label: 'PDF', cat: 'pdf' },
  { to: '/?cat=image', label: 'Images', cat: 'image' },
  { to: '/?cat=data', label: 'Data', cat: 'data' },
  { to: '/?cat=text', label: 'Text', cat: 'text' },
  { to: '/?cat=developer', label: 'Developer', cat: 'developer' },
  { to: '/help', label: 'Help', cat: null },
] as const

function isActive(l: (typeof links)[number], pathname: string, search: string): boolean {
  if (l.to === '/help') return pathname === '/help'
  if (pathname !== '/') return false
  const cat = new URLSearchParams(search).get('cat')
  return l.cat === null ? !cat : cat === l.cat
}

export default function Layout() {
  useDropGuard()
  const { pathname, search } = useLocation()
  // The menu is open only for the route it was opened on, so navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const here = pathname + search // category links only change the query string
  const open = openAt === here
  const setOpen = useCallback((o: boolean) => setOpenAt(o ? here : null), [here])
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
            className="min-h-11 rounded-md border border-slate-400 px-4 py-1 text-sm font-medium lg:hidden"
            aria-expanded={open}
            aria-controls="primary-nav"
            onClick={() => setOpen(!open)}
          >
            Menu
          </button>
          <nav
            id="primary-nav"
            aria-label="Primary"
            className={`${open ? 'block' : 'hidden'} absolute left-0 right-0 top-full z-10 border-b border-slate-300 bg-white p-4 shadow-md lg:static lg:block lg:border-0 lg:p-0 lg:shadow-none`}
          >
            <ul className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-5">
              {links.map((l) => {
                const active = isActive(l, pathname, search)
                return (
                  <li key={l.to}>
                    <Link
                      to={l.to}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-block min-h-11 py-2.5 underline-offset-4 ${active ? 'font-semibold underline' : 'hover:underline'}`}
                    >
                      {l.label}
                    </Link>
                  </li>
                )
              })}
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
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 sm:gap-x-8">
            <nav aria-label="Footer: tools">
              <p className="font-semibold text-slate-900">Tools</p>
              <ul className="mt-1">
                {links
                  .filter((l) => l.cat)
                  .map((l) => (
                    <li key={l.to}>
                      <Link to={l.to} className="inline-block min-h-11 py-2 underline">
                        {l.label === 'Data' ? 'Spreadsheets and data' : l.label}
                      </Link>
                    </li>
                  ))}
              </ul>
            </nav>
            <nav aria-label="Footer: help">
              <p className="font-semibold text-slate-900">Help</p>
              <ul className="mt-1">
                <li>
                  <Link to="/help" className="inline-block min-h-11 py-2 underline">
                    Help and FAQ
                  </Link>
                </li>
                <li>
                  <Link to="/help#report" className="inline-block min-h-11 py-2 underline">
                    Report a problem
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    className="min-h-11 py-2 underline"
                    onClick={() => setHelp(true)}
                  >
                    Keyboard shortcuts
                  </button>
                </li>
              </ul>
            </nav>
            <nav aria-label="Footer: about">
              <p className="font-semibold text-slate-900">About</p>
              <ul className="mt-1">
                <li>
                  <Link to="/privacy" className="inline-block min-h-11 py-2 underline">
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="inline-block min-h-11 py-2 underline">
                    About and licences
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
          <p className="mt-4">
            Free to use, no account needed. The code is MIT licensed. Hosting has real costs; core
            features need no account or API key.
          </p>
        </div>
      </footer>
      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
    </div>
  )
}

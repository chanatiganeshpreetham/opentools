import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'

const links = [
  { to: '/', label: 'Tools', end: true },
  { to: '/privacy', label: 'Privacy', end: false },
]

export default function Layout() {
  const [open, setOpen] = useState(false)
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
            className="rounded border border-slate-400 px-3 py-1 text-sm sm:hidden"
            aria-expanded={open}
            aria-controls="primary-nav"
            onClick={() => setOpen((o) => !o)}
          >
            Menu
          </button>
          <nav
            id="primary-nav"
            aria-label="Primary"
            className={`${open ? 'block' : 'hidden'} absolute left-0 right-0 top-14 border-b border-slate-300 bg-white p-4 sm:static sm:block sm:border-0 sm:p-0`}
          >
            <ul className="flex flex-col gap-3 sm:flex-row sm:gap-6">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      isActive ? 'font-semibold underline' : 'hover:underline'
                    }
                  >
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-5xl px-4 py-6 text-sm text-slate-600">
        Open source (MIT). Hosting has real costs; core features need no account or API key.
      </footer>
    </div>
  )
}
